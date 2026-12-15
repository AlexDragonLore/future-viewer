using FutureViewer.Domain.Entities;
using FutureViewer.DomainServices.DTOs;
using FutureViewer.DomainServices.DTOs.Admin;

namespace FutureViewer.DomainServices.Interfaces;

public interface IReadingRepository
{
    Task<Reading> AddAsync(Reading reading, CancellationToken ct = default);
    Task<Reading?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<bool> RememberGuestForRegistrationAsync(Guid userId, Guid readingId, CancellationToken ct = default);
    Task<Reading?> GetRegistrationGuestAsync(Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<Reading>> GetHistoryAsync(Guid userId, int take = 50, CancellationToken ct = default);
    Task<IReadOnlyList<ReadingHistorySummaryDto>> GetHistorySummaryAsync(Guid userId, int skip, int take, string? search = null, CancellationToken ct = default);
    Task<int> CountHistoryAsync(Guid userId, string? search = null, CancellationToken ct = default);
    Task<IReadOnlyList<Reading>> GetByUserAsync(Guid userId, int take, CancellationToken ct = default);
    Task<IReadOnlyList<Reading>> SearchForAdminAsync(Guid? userId, string? search, int skip, int take, CancellationToken ct = default);
    Task<IReadOnlyList<AdminReadingDto>> SearchAdminListAsync(Guid? userId, string? search, int skip, int take, bool includeInterpretation,
        CancellationToken ct = default, AdminReadingAudience audience = AdminReadingAudience.All, DateTime? asOfUtc = null, AdminReadingReviewFilter? review = null);
    Task<AdminReadingInterpretationDto?> GetAdminInterpretationAsync(Guid id, CancellationToken ct = default);
    Task<int> CountForAdminAsync(Guid? userId, string? search, CancellationToken ct = default,
        AdminReadingAudience audience = AdminReadingAudience.All, DateTime? asOfUtc = null, AdminReadingReviewFilter? review = null);
    Task MarkAdminReadingsViewedAsync(Guid adminId, Guid[] readingIds, CancellationToken ct = default);
    Task UpdateAsync(Reading reading, CancellationToken ct = default);
    Task<bool> AttachGuestAsync(Guid id, Guid userId, string question, string? interpretation, CancellationToken ct = default);
    Task<int> CountTodayByUserAsync(Guid userId, CancellationToken ct = default);
    Task<int> CountByUserAsync(Guid userId, CancellationToken ct = default);
    Task<int> CountAsync(CancellationToken ct = default);
    Task<int> CountSinceAsync(DateTime fromUtc, CancellationToken ct = default);
    Task<IReadOnlyList<ReadingRetentionDay>> GetReadingRetentionAsync(
        DateOnly fromUtc, DateOnly todayUtc, CancellationToken ct = default);
    Task<IReadOnlyList<DateTime>> GetDistinctReadingDatesAsync(Guid userId, DateTime fromUtc, CancellationToken ct = default);
}
