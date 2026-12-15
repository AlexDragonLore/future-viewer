using System.Text.Json.Serialization;

namespace FutureViewer.DomainServices.DTOs;

public sealed record GuestReadingContinuation(string Ticket, DateTimeOffset ExpiresAt);

public sealed class AuthResponse
{
    public required string AccessToken { get; init; }
    public required DateTime ExpiresAt { get; init; }
    public required Guid UserId { get; init; }
    public required string Email { get; init; }
    public required bool IsAdmin { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public GuestReadingContinuation? GuestReading { get; init; }
}
