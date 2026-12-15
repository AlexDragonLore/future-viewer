using FutureViewer.Domain.Entities;
using FutureViewer.DomainServices.DTOs;
using FutureViewer.DomainServices.Interfaces;

namespace FutureViewer.DomainServices.Services;

public sealed class GuestRegistrationService(IReadingRepository readings, IGuestReadingTickets tickets)
{
    public async Task<bool> RememberAsync(Guid userId, string? ticket, CancellationToken ct)
    {
        // Expired previews never prevent creating an ordinary account.
        if (string.IsNullOrWhiteSpace(ticket) || tickets.TryReadId(ticket) is not { } readingId) return false;
        return await readings.RememberGuestForRegistrationAsync(userId, readingId, ct);
    }

    public async Task<bool> HasPreviewAsync(Guid userId, CancellationToken ct) =>
        await readings.GetRegistrationGuestAsync(userId, ct) is not null;

    public async Task<GuestReadingContinuation?> ResumeAsync(User user, CancellationToken ct)
    {
        if (!user.IsEmailVerified) return null;
        var reading = await readings.GetRegistrationGuestAsync(user.Id, ct);
        if (reading is null || reading.CreatedAt + GuestReadingRetention.AccessDuration <= DateTime.UtcNow)
            return null;
        // Reissue only for the original lifetime. Opening the preview will still
        // go through the normal owner, access and idempotency checks.
        return tickets.CreateContinuation(ReadingService.Map(reading, Spread.From(reading.SpreadType)));
    }
}
