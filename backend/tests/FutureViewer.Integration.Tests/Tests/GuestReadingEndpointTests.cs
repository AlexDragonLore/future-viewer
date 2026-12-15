using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using FutureViewer.Domain.Enums;
using FutureViewer.DomainServices.DTOs;
using FutureViewer.DomainServices.Interfaces;
using FutureViewer.Host.Auth;
using FutureViewer.Infrastructure.Persistence;
using FutureViewer.Integration.Tests.Fixtures;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FutureViewer.Integration.Tests.Tests;

public sealed class GuestReadingEndpointTests(IntegrationTestFixture fixture) : IClassFixture<IntegrationTestFixture>
{
    private static CreateReadingRequest Request(SpreadType spread = SpreadType.ThreeCard) => new()
    {
        SpreadType = spread, Question = "На что мне сейчас стоит обратить внимание?", SaveToHistory = true
    };

    private async Task<GuestReadingResponse> CreateGuest(HttpClient? client = null)
    {
        var response = await (client ?? fixture.CreateClient()).PostAsJsonAsync("/api/readings/guest", Request());
        response.EnsureSuccessStatusCode();
        response.Headers.CacheControl!.NoStore.Should().BeTrue();
        return (await response.Content.ReadFromJsonAsync<GuestReadingResponse>())!;
    }

    private async Task<HttpClient> Login()
    {
        var client = fixture.CreateClient();
        var auth = await fixture.RegisterAndLoginAsync(client, $"guest-{Guid.NewGuid():N}@example.com", "password123");
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        return client;
    }

    [Fact]
    public async Task Guest_gets_three_cards_and_only_half_the_interpretation_then_resumes_same_result()
    {
        var guest = await CreateGuest();
        guest.Reading.Cards.Should().HaveCount(3);
        guest.Reading.IsPreview.Should().BeTrue();
        guest.ExpiresAt.Should().BeCloseTo(DateTimeOffset.UtcNow.AddHours(24), TimeSpan.FromSeconds(10));
        guest.Ticket.Should().NotContain("Stub interpretation");

        var anonymous = fixture.CreateClient();
        var request = new GuestReadingTicketRequest(guest.Ticket);
        var preview = await (await anonymous.PostAsJsonAsync("/api/readings/guest/preview", request))
            .Content.ReadFromJsonAsync<ReadingResult>();
        preview.Should().BeEquivalentTo(guest.Reading);
        (await anonymous.PostAsJsonAsync("/api/readings/guest/unlock", request)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await anonymous.GetAsync($"/api/readings/{guest.Reading.Id}")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        using (var anonymousScope = fixture.Services.CreateScope())
        {
            var anonymousReading = (await anonymousScope.ServiceProvider.GetRequiredService<IReadingRepository>()
                .GetByIdAsync(guest.Reading.Id))!;
            anonymousReading.UserId.Should().BeNull();
            anonymousReading.SavedToHistory.Should().BeFalse();
            anonymousReading.Question.Should().Be(Request().Question);
            anonymousReading.AiInterpretation.Should().NotBeNullOrWhiteSpace();
            anonymousReading.AiInterpretation!.Length.Should().BeGreaterThan(guest.Reading.Interpretation!.Length);
        }

        var owner = await Login();
        var response = await owner.PostAsJsonAsync("/api/readings/guest/unlock", request);
        response.EnsureSuccessStatusCode();
        response.Headers.CacheControl!.NoStore.Should().BeTrue();
        var full = (await response.Content.ReadFromJsonAsync<ReadingResult>())!;
        full.IsPreview.Should().BeFalse();
        full.Id.Should().Be(guest.Reading.Id);
        full.Cards.Should().BeEquivalentTo(guest.Reading.Cards);
        full.Interpretation.Should().StartWith(guest.Reading.Interpretation![..^1]);
        guest.Reading.Interpretation.Length.Should().BeLessThanOrEqualTo(full.Interpretation!.Length / 2 + 1);

        // Idempotent resume saves the same full reading without consuming another draw.
        (await owner.PostAsJsonAsync("/api/readings/guest/unlock", request)).EnsureSuccessStatusCode();
        var history = (await (await owner.GetAsync("/api/readings/history")).Content.ReadFromJsonAsync<ReadingResult[]>())!;
        var historyReading = history.Should().ContainSingle().Which;
        historyReading.Should().BeEquivalentTo(full, options => options.Excluding(reading => reading.CreatedAt));
        historyReading.CreatedAt.Should().BeCloseTo(full.CreatedAt, TimeSpan.FromMicroseconds(1),
            "PostgreSQL timestamps have microsecond precision");
        var detail = await (await owner.GetAsync($"/api/readings/{full.Id}")).Content.ReadFromJsonAsync<ReadingResult>();
        detail.Should().BeEquivalentTo(full, options => options.Excluding(reading => reading.CreatedAt));
        detail!.CreatedAt.Should().Be(historyReading.CreatedAt);
        using var scope = fixture.Services.CreateScope();
        var readings = scope.ServiceProvider.GetRequiredService<IReadingRepository>();
        var stored = (await readings.GetByIdAsync(full.Id))!;
        stored.Question.Should().Be(full.Question);
        stored.AiInterpretation.Should().Be(full.Interpretation);
        stored.SavedToHistory.Should().BeTrue();
        (await readings.CountByUserAsync(stored.UserId!.Value)).Should().Be(1);
        var status = (await (await owner.GetAsync("/api/subscription/status")).Content.ReadFromJsonAsync<SubscriptionStatusDto>())!;
        status.CanCreateIntroReading.Should().BeFalse();
        status.CanCreateFreeReading.Should().BeFalse();
        (await owner.PostAsJsonAsync("/api/readings", Request())).StatusCode.Should().Be(HttpStatusCode.PaymentRequired);
        (await owner.PostAsJsonAsync("/api/readings", Request(SpreadType.SingleCard))).StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
    }

    [Fact]
    public async Task Registering_and_verifying_email_opens_the_full_original_guest_reading()
    {
        var browser = fixture.CreateClient();
        var guest = await CreateGuest(browser);
        var ticketRequest = new GuestReadingTicketRequest(guest.Ticket);
        var protectedReading = fixture.Services.GetRequiredService<GuestReadingTickets>().Read(guest.Ticket);
        protectedReading.IsPreview.Should().BeFalse();
        protectedReading.Interpretation!.Length.Should().BeGreaterThan(guest.Reading.Interpretation!.Length);

        string fullInterpretation;
        using (var scope = fixture.Services.CreateScope())
        {
            var stored = (await scope.ServiceProvider.GetRequiredService<IReadingRepository>()
                .GetByIdAsync(guest.Reading.Id))!;
            fullInterpretation = stored.AiInterpretation!;
            protectedReading.Interpretation.Should().Be(fullInterpretation);
        }

        var email = $"verified-guest-{Guid.NewGuid():N}@example.com";
        var registration = await browser.PostAsJsonAsync("/api/auth/register",
            AuthTestExtensions.CreateRegistrationRequest(email, "password123", guest.Ticket));
        registration.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var registered = (await registration.Content.ReadFromJsonAsync<RegisterResponse>())!;
        registered.VerificationRequired.Should().BeTrue();
        (await browser.PostAsJsonAsync("/api/readings/guest/unlock", ticketRequest))
            .StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var emailBody = fixture.EmailSender.LastFor(email)!.HtmlBody;
        emailBody.Should().Contain("Ваш расклад").And.Contain("дочитать")
            .And.NotContain(guest.Ticket).And.NotContain(guest.Reading.Id.ToString())
            .And.NotContain(guest.Reading.Question).And.NotContain(fullInterpretation);
        const string marker = "token=";
        var tokenStart = emailBody.IndexOf(marker, StringComparison.Ordinal);
        tokenStart.Should().BeGreaterThanOrEqualTo(0);
        tokenStart += marker.Length;
        var tokenEnd = emailBody.IndexOfAny(['\"', '<', '&'], tokenStart);
        if (tokenEnd < 0) tokenEnd = emailBody.Length;
        var verificationToken = Uri.UnescapeDataString(emailBody[tokenStart..tokenEnd]);

        // Use the real verification endpoint in a separate client, as an email link does.
        var emailBrowser = fixture.CreateClient();
        var verification = await emailBrowser.PostAsJsonAsync("/api/auth/verify-email",
            new VerifyEmailRequest { Token = verificationToken });
        verification.StatusCode.Should().Be(HttpStatusCode.OK);
        var verified = (await verification.Content.ReadFromJsonAsync<AuthResponse>())!;
        verified.UserId.Should().NotBeEmpty();
        verified.Email.Should().Be(email);
        emailBrowser.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", verified.AccessToken);

        // The email browser has no local state from the registration browser.
        // Reissuing the ticket must not extend the lifetime or consume an attempt.
        verified.GuestReading.Should().NotBeNull();
        verified.GuestReading!.ExpiresAt.Should().BeCloseTo(guest.ExpiresAt, TimeSpan.FromMicroseconds(1));
        using (var pendingScope = fixture.Services.CreateScope())
        {
            var pendingDb = pendingScope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await pendingDb.GuestReadingRegistrations.SingleAsync(x => x.UserId == verified.UserId))
                .ReadingId.Should().Be(guest.Reading.Id);
            (await pendingDb.Readings.SingleAsync(x => x.Id == guest.Reading.Id)).UserId.Should().BeNull();
        }
        var resumedTicket = new GuestReadingTicketRequest(verified.GuestReading.Ticket);
        var unlockedResponse = await emailBrowser.PostAsJsonAsync("/api/readings/guest/unlock", resumedTicket);
        unlockedResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var unlocked = (await unlockedResponse.Content.ReadFromJsonAsync<ReadingResult>())!;
        unlocked.Should().BeEquivalentTo(protectedReading, opts => opts.Excluding(r => r.CreatedAt));
        unlocked.CreatedAt.Should().BeCloseTo(protectedReading.CreatedAt, TimeSpan.FromMicroseconds(1));
        unlocked.IsPreview.Should().BeFalse();
        unlocked.Interpretation.Should().Be(fullInterpretation);
        unlocked.Cards.Should().HaveCount(3);

        // A retry after the intro/daily quota is consumed still returns the full same result.
        var retryResponse = await emailBrowser.PostAsJsonAsync("/api/readings/guest/unlock", ticketRequest);
        retryResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        (await retryResponse.Content.ReadFromJsonAsync<ReadingResult>()).Should().BeEquivalentTo(protectedReading);
        using var claimedScope = fixture.Services.CreateScope();
        (await claimedScope.ServiceProvider.GetRequiredService<AppDbContext>().GuestReadingRegistrations
            .AnyAsync(x => x.ReadingId == unlocked.Id)).Should().BeFalse();
        var readings = claimedScope.ServiceProvider.GetRequiredService<IReadingRepository>();
        var claimed = (await readings.GetByIdAsync(unlocked.Id))!;
        claimed.UserId.Should().Be(verified.UserId);
        claimed.AiInterpretation.Should().Be(fullInterpretation);
        claimed.SavedToHistory.Should().BeTrue();
        (await readings.CountByUserAsync(verified.UserId)).Should().Be(1);
        var status = (await (await emailBrowser.GetAsync("/api/subscription/status"))
            .Content.ReadFromJsonAsync<SubscriptionStatusDto>())!;
        status.CanCreateIntroReading.Should().BeFalse();
        status.FreeReadingsUsedToday.Should().Be(1);
        status.DailyResetAt.Should().Be(DateTime.UtcNow.Date.AddDays(1));
        status.RecentReadingDays.Should().Equal(DateOnly.FromDateTime(guest.Reading.CreatedAt));
        var nextLogin = await browser.PostAsJsonAsync("/api/auth/login", new { email, password = "password123" });
        (await nextLogin.Content.ReadFromJsonAsync<AuthResponse>())!.GuestReading.Should().BeNull();
    }

    [Fact]
    public async Task Resend_keeps_original_preview_and_a_repeat_registration_cannot_replace_it()
    {
        var browser = fixture.CreateClient();
        var guest = await CreateGuest();
        var other = await CreateGuest();
        var email = $"resend-guest-{Guid.NewGuid():N}@example.com";
        foreach (var ticket in new[] { guest.Ticket, other.Ticket })
        {
            var response = await browser.PostAsJsonAsync("/api/auth/register",
                AuthTestExtensions.CreateRegistrationRequest(email, "password123", ticket));
            response.StatusCode.Should().Be(HttpStatusCode.Accepted);
            (await response.Content.ReadAsStringAsync()).Should().NotContain("ticket").And.NotContain(guest.Reading.Question);
        }
        using var scope = fixture.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.SingleAsync(u => u.Email == email);
        user.EmailVerificationSentAt = DateTime.UtcNow.AddMinutes(-2);
        await db.SaveChangesAsync();
        (await browser.PostAsJsonAsync("/api/auth/resend-verification", new { email })).EnsureSuccessStatusCode();
        var mail = fixture.EmailSender.LastFor(email)!;
        mail.HtmlBody.Should().Contain("Ваш расклад").And.NotContain(guest.Ticket);
        var token = mail.HtmlBody.Split("token=")[1].Split('"')[0];
        var verified = await fixture.CreateClient().PostAsJsonAsync("/api/auth/verify-email", new { token });
        verified.EnsureSuccessStatusCode();
        var auth = (await verified.Content.ReadFromJsonAsync<AuthResponse>())!;
        fixture.Services.GetRequiredService<GuestReadingTickets>().Read(auth.GuestReading!.Ticket).Id.Should().Be(guest.Reading.Id);
        var login = await browser.PostAsJsonAsync("/api/auth/login", new { email, password = "password123" });
        (await login.Content.ReadFromJsonAsync<AuthResponse>())!.GuestReading.Should().NotBeNull();
    }

    [Fact]
    public async Task Correcting_the_registration_address_transfers_the_pending_link_only_to_the_last_address()
    {
        var client = fixture.CreateClient();
        var guest = await CreateGuest(client);
        var wrong = $"typo-{Guid.NewGuid():N}@example.com";
        var corrected = $"correct-{Guid.NewGuid():N}@example.com";
        foreach (var email in new[] { wrong, corrected })
        {
            var response = await client.PostAsJsonAsync("/api/auth/register",
                AuthTestExtensions.CreateRegistrationRequest(email, "password123", guest.Ticket));
            response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        }

        async Task<AuthResponse> ConfirmAsync(string email)
        {
            var token = fixture.EmailSender.LastFor(email)!.HtmlBody.Split("token=")[1].Split('"')[0];
            var response = await fixture.CreateClient().PostAsJsonAsync("/api/auth/verify-email", new { token });
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        }

        (await ConfirmAsync(wrong)).GuestReading.Should().BeNull();
        var owner = await ConfirmAsync(corrected);
        owner.GuestReading.Should().NotBeNull();
        owner.GuestReading!.ExpiresAt.Should().BeCloseTo(guest.ExpiresAt, TimeSpan.FromMicroseconds(1));
        fixture.Services.GetRequiredService<GuestReadingTickets>().Read(owner.GuestReading.Ticket)
            .Id.Should().Be(guest.Reading.Id);
    }

    [Fact]
    public async Task Invalid_ticket_and_expired_association_never_grant_a_preview()
    {
        var browser = fixture.CreateClient();
        var guest = await CreateGuest();
        using var scope = fixture.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        foreach (var ticket in new[] { guest.Reading.Id.ToString(), "not-a-ticket", guest.Ticket })
        {
            var email = $"expired-guest-{Guid.NewGuid():N}@example.com";
            var response = await browser.PostAsJsonAsync("/api/auth/register",
                AuthTestExtensions.CreateRegistrationRequest(email, "password123", ticket));
            response.StatusCode.Should().Be(HttpStatusCode.Accepted);
            var user = await db.Users.SingleAsync(u => u.Email == email);
            var link = db.GuestReadingRegistrations.Where(x => x.UserId == user.Id);
            (await link.AnyAsync()).Should().Be(ticket == guest.Ticket);
            await link.ExecuteUpdateAsync(b => b.SetProperty(x => x.ExpiresAt, DateTime.UtcNow.AddSeconds(-1)));
            var token = fixture.EmailSender.LastFor(email)!.HtmlBody.Split("token=")[1].Split('"')[0];
            var verified = await fixture.CreateClient().PostAsJsonAsync("/api/auth/verify-email", new { token });
            verified.EnsureSuccessStatusCode();
            (await verified.Content.ReadFromJsonAsync<AuthResponse>())!.GuestReading.Should().BeNull();
        }
        await scope.ServiceProvider.GetRequiredService<IPrivacyRepository>().PurgeGuestReadingsBeforeAsync(DateTime.UtcNow.AddDays(-30));
        (await db.GuestReadingRegistrations.AnyAsync(l => l.ReadingId == guest.Reading.Id)).Should().BeFalse();
        (await db.Readings.AnyAsync(r => r.Id == guest.Reading.Id && r.UserId == null)).Should().BeTrue();
    }

    [Fact]
    public async Task Guest_ticket_expires_twenty_four_hours_after_creation()
    {
        var guest = await CreateGuest();
        guest.ExpiresAt.Should().Be(new DateTimeOffset(guest.Reading.CreatedAt, TimeSpan.Zero).AddHours(24));
    }

    [Fact]
    public async Task Guest_content_retained_beyond_access_expiry_cannot_be_claimed()
    {
        var guest = await CreateGuest();
        using var scope = fixture.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var expiredAt = DateTime.UtcNow.AddDays(-3);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE readings SET created_at = {expiredAt} WHERE id = {guest.Reading.Id}");
        var privacy = scope.ServiceProvider.GetRequiredService<IPrivacyRepository>();
        await privacy.PurgeGuestReadingsBeforeAsync(DateTime.UtcNow.AddDays(-30));
        await privacy.PurgeUnsavedReadingsBeforeAsync(DateTime.UtcNow.AddHours(-48));
        var retained = await db.Readings.AsNoTracking().SingleAsync(x => x.Id == guest.Reading.Id);
        retained.Question.Should().Be(guest.Reading.Question);
        retained.AiInterpretation.Should().NotBeNullOrWhiteSpace();

        var owner = await Login();
        var response = await owner.PostAsJsonAsync("/api/readings/guest/unlock", new GuestReadingTicketRequest(guest.Ticket));
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Unlock_does_not_restore_a_reading_removed_from_history()
    {
        var guest = await CreateGuest();
        var owner = await Login();
        var request = new GuestReadingTicketRequest(guest.Ticket);
        (await owner.PostAsJsonAsync("/api/readings/guest/unlock", request)).EnsureSuccessStatusCode();
        (await owner.DeleteAsync($"/api/readings/{guest.Reading.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await owner.PostAsJsonAsync("/api/readings/guest/unlock", request)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await (await owner.GetAsync("/api/readings/history")).Content.ReadFromJsonAsync<ReadingResult[]>()).Should().BeEmpty();
    }

    [Fact]
    public async Task Guest_rejects_other_spreads_and_personal_data()
    {
        var client = fixture.CreateClient();
        (await client.PostAsJsonAsync("/api/readings/guest", Request(SpreadType.CelticCross)))
            .StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        (await client.PostAsJsonAsync("/api/readings/guest", new CreateReadingRequest
        {
            SpreadType = SpreadType.SingleCard, Question = "Напиши ответ для ivan@example.com"
        })).StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
    }

    [Fact]
    public async Task Existing_single_card_guest_tickets_can_still_be_claimed()
    {
        var response = await fixture.CreateClient().PostAsJsonAsync("/api/readings/guest", Request(SpreadType.SingleCard));
        response.EnsureSuccessStatusCode();
        var guest = (await response.Content.ReadFromJsonAsync<GuestReadingResponse>())!;
        guest.Reading.Cards.Should().ContainSingle();
        var owner = await Login();

        (await owner.PostAsJsonAsync("/api/readings/guest/unlock", new GuestReadingTicketRequest(guest.Ticket)))
            .EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync("/api/readings", Request())).StatusCode.Should().Be(HttpStatusCode.PaymentRequired);
    }

    [Fact]
    public async Task One_account_cannot_claim_two_intro_readings_even_concurrently()
    {
        var first = await CreateGuest();
        var second = await CreateGuest();
        var owner = await Login();
        var responses = await Task.WhenAll(
            owner.PostAsJsonAsync("/api/readings/guest/unlock", new GuestReadingTicketRequest(first.Ticket)),
            owner.PostAsJsonAsync("/api/readings/guest/unlock", new GuestReadingTicketRequest(second.Ticket)));

        responses.Select(r => r.StatusCode).Should().BeEquivalentTo([HttpStatusCode.OK, HttpStatusCode.PaymentRequired]);
        var history = await (await owner.GetAsync("/api/readings/history")).Content.ReadFromJsonAsync<ReadingResult[]>();
        history.Should().ContainSingle();
    }

    [Fact]
    public async Task Guest_creation_is_rate_limited_per_client()
    {
        var client = fixture.CreateClient();
        for (var i = 0; i < 3; i++) await CreateGuest(client);
        var limited = await client.PostAsJsonAsync("/api/readings/guest", Request());
        limited.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        limited.Headers.RetryAfter.Should().NotBeNull();
        limited.Headers.RetryAfter!.Delta.Should().BePositive().And.BeLessThanOrEqualTo(TimeSpan.FromHours(1));
        (await limited.Content.ReadAsStringAsync()).Should().Contain("rate_limited").And.Contain("мин");
        await CreateGuest(); // Another client has its own allowance.
    }

    [Fact]
    public async Task Ticket_cannot_be_claimed_by_two_accounts_even_concurrently()
    {
        var guest = await CreateGuest();
        var first = await Login();
        var second = await Login();
        var request = new GuestReadingTicketRequest(guest.Ticket);
        var responses = await Task.WhenAll(
            first.PostAsJsonAsync("/api/readings/guest/unlock", request),
            second.PostAsJsonAsync("/api/readings/guest/unlock", request));
        responses.Select(r => r.StatusCode).Should().BeEquivalentTo([HttpStatusCode.OK, HttpStatusCode.NotFound]);
    }

    [Theory]
    [InlineData("tampered")]
    [InlineData("expired")]
    public async Task Invalid_ticket_cannot_restore_preview_or_unlock(string kind)
    {
        var guest = await CreateGuest();
        var ticket = guest.Ticket[..^5] + "xxxxx";
        if (kind == "expired")
        {
            var provider = fixture.Services.GetRequiredService<IDataProtectionProvider>();
            ticket = provider.CreateProtector("FutureViewer.GuestReading.v1").ToTimeLimitedDataProtector()
                .Protect(JsonSerializer.Serialize(guest.Reading), DateTimeOffset.UtcNow.AddMinutes(-1));
        }
        var request = new GuestReadingTicketRequest(ticket);
        (await fixture.CreateClient().PostAsJsonAsync("/api/readings/guest/preview", request))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await (await Login()).PostAsJsonAsync("/api/readings/guest/unlock", request))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
