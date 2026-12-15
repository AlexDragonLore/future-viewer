namespace FutureViewer.DomainServices.DTOs.Admin;

public sealed class AdminStatsDto
{
    public required int TotalUsers { get; init; }
    public required int AdminCount { get; init; }
    public required int ActiveSubscriptions { get; init; }
    public required int ReadingsToday { get; init; }
    public required int ReadingsThisWeek { get; init; }
    public required DateOnly RetentionFrom { get; init; }
    public required DateOnly RetentionThrough { get; init; }
    public required IReadOnlyList<ReadingRetentionDay> Retention { get; init; }
}

/// <summary>One cohort per first reading date in UTC. Null means the observation day is incomplete.</summary>
public sealed record ReadingRetentionDay(DateOnly Date, int Started, int? ReturnedD1, int? ReturnedD7);
