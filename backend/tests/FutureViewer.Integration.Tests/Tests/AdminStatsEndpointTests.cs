using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using FluentAssertions;
using FutureViewer.Domain.Entities;
using FutureViewer.Domain.Enums;
using FutureViewer.DomainServices.DTOs;
using FutureViewer.DomainServices.DTOs.Admin;
using FutureViewer.DomainServices.Interfaces;
using FutureViewer.Infrastructure.Persistence;
using FutureViewer.Integration.Tests.Fixtures;
using Microsoft.Extensions.DependencyInjection;

namespace FutureViewer.Integration.Tests.Tests;

public sealed class AdminStatsEndpointTests : IClassFixture<IntegrationTestFixture>
{
    private readonly IntegrationTestFixture _fixture;

    public AdminStatsEndpointTests(IntegrationTestFixture fixture)
    {
        _fixture = fixture;
    }

    [Fact]
    public async Task Stats_endpoint_requires_admin_role()
    {
        var (client, _) = await CreateAuthenticatedClient(asAdmin: false);

        var response = await client.GetAsync("/api/admin/stats");

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Stats_endpoint_returns_aggregate_counts()
    {
        var (adminClient, _) = await CreateAuthenticatedClient(asAdmin: true);
        var (userClient, _) = await CreateAuthenticatedSubscribedClient();
        await CreateReading(userClient);

        var response = await adminClient.GetAsync("/api/admin/stats");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var stats = await response.Content.ReadFromJsonAsync<AdminStatsDto>();
        stats.Should().NotBeNull();
        stats!.TotalUsers.Should().BeGreaterThanOrEqualTo(2);
        stats.AdminCount.Should().BeGreaterThanOrEqualTo(1);
        stats.ActiveSubscriptions.Should().BeGreaterThanOrEqualTo(1);
        stats.ReadingsToday.Should().BeGreaterThanOrEqualTo(1);
        stats.ReadingsThisWeek.Should().BeGreaterThanOrEqualTo(1);
    }

    [Fact]
    public async Task Retention_counts_each_account_on_exact_completed_utc_days_only()
    {
        var (client, admin) = await CreateAuthenticatedClient(asAdmin: true);
        var (_, regular) = await CreateAuthenticatedClient(asAdmin: false);
        var (_, occasional) = await CreateAuthenticatedClient(asAdmin: false);
        var (_, older) = await CreateAuthenticatedClient(asAdmin: false);
        var (_, recent) = await CreateAuthenticatedClient(asAdmin: false);
        var (_, yesterday) = await CreateAuthenticatedClient(asAdmin: false);
        var today = DateTime.UtcNow.Date;
        var first = today.AddDays(-28);

        using var scope = _fixture.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        void Visit(Guid? user, DateTime time) => db.Readings.Add(new Reading
        {
            UserId = user, CreatedAt = time, Question = "Сегодня?", SpreadType = SpreadType.SingleCard
        });

        Visit(admin.UserId, first);
        Visit(null, first);
        Visit(older.UserId, first.AddSeconds(-1));
        Visit(older.UserId, first.AddDays(1));
        Visit(regular.UserId, first.AddDays(1).AddSeconds(-1));
        Visit(regular.UserId, first.AddDays(1));
        Visit(regular.UserId, first.AddDays(2).AddSeconds(-1));
        Visit(regular.UserId, first.AddDays(7));
        Visit(regular.UserId, first.AddDays(7).AddHours(12));
        Visit(occasional.UserId, first);
        Visit(occasional.UserId, first.AddHours(12));
        Visit(occasional.UserId, first.AddDays(2));
        Visit(occasional.UserId, first.AddDays(8));
        Visit(recent.UserId, today.AddDays(-7));
        Visit(recent.UserId, today);
        Visit(yesterday.UserId, today.AddDays(-1));
        Visit(yesterday.UserId, today);
        await db.SaveChangesAsync();

        var stats = await client.GetFromJsonAsync<AdminStatsDto>("/api/admin/stats");
        var day = DateOnly.FromDateTime(today);
        stats!.RetentionFrom.Should().Be(day.AddDays(-28));
        stats.RetentionThrough.Should().Be(day.AddDays(-1));
        stats.Retention.Should().Equal(
            new ReadingRetentionDay(day.AddDays(-1), 1, null, null),
            new ReadingRetentionDay(day.AddDays(-7), 1, 0, null),
            new ReadingRetentionDay(day.AddDays(-28), 2, 1, 1));
    }

    private async Task<Guid> CreateReading(HttpClient client)
    {
        var created = await client.PostAsJsonAsync("/api/readings",
            new CreateReadingRequest { SpreadType = SpreadType.SingleCard, Question = "Today?" });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var reading = await created.Content.ReadFromJsonAsync<ReadingResult>();
        return reading!.Id;
    }

    private async Task<(HttpClient Client, AuthResponse Auth)> CreateAuthenticatedClient(bool asAdmin)
    {
        var client = _fixture.CreateClient();
        var email = $"admin-stats-{Guid.NewGuid():N}@example.com";

        var auth = await _fixture.RegisterAndLoginAsync(client, email, "password123");

        if (asAdmin)
        {
            using var scope = _fixture.Services.CreateScope();
            var users = scope.ServiceProvider.GetRequiredService<IUserRepository>();
            var user = await users.GetByIdAsync(auth!.UserId);
            user!.IsAdmin = true;
            await users.UpdateAsync(user);

            var login = await client.PostAsJsonAsync("/api/auth/login",
                new LoginRequest { Email = email, Password = "password123" });
            auth = await login.Content.ReadFromJsonAsync<AuthResponse>();
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth!.AccessToken);
        return (client, auth);
    }

    private async Task<(HttpClient Client, AuthResponse Auth)> CreateAuthenticatedSubscribedClient()
    {
        var client = _fixture.CreateClient();
        var email = $"user-stats-{Guid.NewGuid():N}@example.com";

        var auth = await _fixture.RegisterAndLoginAsync(client, email, "password123");
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth!.AccessToken);

        using var scope = _fixture.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<IUserRepository>();
        var user = await users.GetByIdAsync(auth.UserId);
        user!.SubscriptionStatus = SubscriptionStatus.Active;
        user.SubscriptionExpiresAt = DateTime.UtcNow.AddDays(30);
        await users.UpdateAsync(user);

        return (client, auth);
    }
}
