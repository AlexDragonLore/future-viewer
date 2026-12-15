namespace FutureViewer.Domain.Entities;

// Short-lived handoff between the browser that registered and the browser
// that verifies the email. Ownership still changes only on a successful claim.
public sealed class GuestReadingRegistration
{
    public required Guid ReadingId { get; init; }
    public required Guid UserId { get; init; }
    public required DateTime ExpiresAt { get; init; }
}
