using FutureViewer.Domain.Entities;
using FutureViewer.Domain.Enums;
using FutureViewer.DomainServices;
using FutureViewer.DomainServices.DTOs;
using FutureViewer.DomainServices.DTOs.Admin;
using FutureViewer.DomainServices.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace FutureViewer.Infrastructure.Persistence.Repositories;

public sealed class ReadingRepository : IReadingRepository
{
    private readonly AppDbContext _db;

    public ReadingRepository(AppDbContext db)
    {
        _db = db;
    }

    public async Task<Reading> AddAsync(Reading reading, CancellationToken ct = default)
    {
        foreach (var rc in reading.Cards)
        {
            _db.Entry(rc.Card).State = EntityState.Unchanged;
        }
        await _db.Readings.AddAsync(reading, ct);
        await _db.SaveChangesAsync(ct);
        return reading;
    }

    public async Task<Reading?> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        return await _db.Readings
            .Include(r => r.Cards)
            .ThenInclude(c => c.Card)
            .FirstOrDefaultAsync(r => r.Id == id, ct);
    }

    public async Task<bool> RememberGuestForRegistrationAsync(Guid userId, Guid readingId, CancellationToken ct = default)
    {
        // The id comes from an authenticated ticket, never from a client-supplied id.
        // Correcting a mistyped address supersedes the older pending association.
        var now = DateTime.UtcNow;
        var lifetime = GuestReadingRetention.AccessDuration;
        var cutoff = now - lifetime;
        var rows = await _db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO guest_reading_registrations (reading_id, user_id, expires_at)
            SELECT id, {userId}, created_at + {lifetime}
            FROM readings
            WHERE id = {readingId} AND user_id IS NULL AND NOT saved_to_history
              AND deleted_from_history_at IS NULL AND created_at > {cutoff}
              AND ai_interpretation IS NOT NULL AND ai_interpretation <> ''
            FOR UPDATE
            ON CONFLICT (reading_id) DO UPDATE SET user_id = excluded.user_id
            """, ct);
        return rows == 1;
    }

    public Task<Reading?> GetRegistrationGuestAsync(Guid userId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var cutoff = now - GuestReadingRetention.AccessDuration;
        return _db.Readings.AsNoTracking()
            .Include(r => r.Cards).ThenInclude(c => c.Card)
            .Where(r => r.UserId == null && !r.SavedToHistory && r.DeletedFromHistoryAt == null
                && r.CreatedAt > cutoff && r.AiInterpretation != null && r.AiInterpretation != ""
                && _db.GuestReadingRegistrations.Any(link => link.ReadingId == r.Id
                    && link.UserId == userId && link.ExpiresAt > now))
            .SingleOrDefaultAsync(ct);
    }

    public async Task<IReadOnlyList<Reading>> GetHistoryAsync(Guid userId, int take = 50, CancellationToken ct = default)
    {
        return await _db.Readings
            .Include(r => r.Cards)
            .ThenInclude(c => c.Card)
            .Where(r => r.UserId == userId && r.SavedToHistory && r.DeletedFromHistoryAt == null)
            .OrderByDescending(r => r.CreatedAt)
            .Take(take)
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<Reading>> GetByUserAsync(Guid userId, int take, CancellationToken ct = default)
    {
        return await _db.Readings
            .Where(r => r.UserId == userId)
            .OrderByDescending(r => r.CreatedAt)
            .Take(take)
            .ToListAsync(ct);
    }

    private IQueryable<Reading> VisibleHistory(Guid userId, string? search)
    {
        var visible = _db.Readings.AsNoTracking()
            .Where(r => r.UserId == userId && r.SavedToHistory && r.DeletedFromHistoryAt == null);
        if (string.IsNullOrWhiteSpace(search)) return visible;

        var term = search.Trim().ToLowerInvariant().Replace('ё', 'е');
        var spreads = Enum.GetValues<SpreadType>()
            .Where(type => Spread.From(type).Name.ToLowerInvariant().Replace('ё', 'е').Contains(term)
                || (type == SpreadType.ThreeCard && "три карты".Contains(term)))
            .ToArray();
        return visible.Where(r => spreads.Contains(r.SpreadType)
            || r.Question.ToLower().Replace("ё", "е").Contains(term)
            || r.Cards.Any(c => c.Card.Name.ToLower().Replace("ё", "е").Contains(term)));
    }

    public async Task<IReadOnlyList<ReadingHistorySummaryDto>> GetHistorySummaryAsync(
        Guid userId, int skip, int take, string? search = null, CancellationToken ct = default) =>
        await VisibleHistory(userId, search).OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Skip(skip).Take(take)
            .Select(r => new ReadingHistorySummaryDto
            {
                Id = r.Id, SpreadType = r.SpreadType, Question = r.Question,
                CreatedAt = r.CreatedAt, DeckType = r.DeckType,
                // Substring is evaluated by PostgreSQL; the full body never leaves the database for this list.
                InterpretationPreview = r.AiInterpretation == null
                    ? null : r.AiInterpretation.Substring(0, ReadingHistorySummaryDto.PreviewLength)
            }).ToListAsync(ct);

    public Task<int> CountHistoryAsync(Guid userId, string? search = null, CancellationToken ct = default) =>
        VisibleHistory(userId, search).CountAsync(ct);

    public async Task UpdateAsync(Reading reading, CancellationToken ct = default)
    {
        if (_db.Entry(reading).State == EntityState.Detached)
            _db.Readings.Update(reading);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<Reading>> SearchForAdminAsync(
        Guid? userId, string? search, int skip, int take, CancellationToken ct = default) =>
        await AdminReadingsQuery(userId, search)
            .Include(r => r.User)
            .OrderByDescending(r => r.CreatedAt)
            .ThenByDescending(r => r.Id)
            .Skip(skip)
            .Take(take)
            .ToListAsync(ct);

    public Task<int> CountForAdminAsync(Guid? userId, string? search, CancellationToken ct = default,
        AdminReadingAudience audience = AdminReadingAudience.All, DateTime? asOfUtc = null, AdminReadingReviewFilter? review = null) =>
        AdminReadingsQuery(userId, search, audience, asOfUtc, review).CountAsync(ct);

    public async Task<IReadOnlyList<AdminReadingDto>> SearchAdminListAsync(
        Guid? userId, string? search, int skip, int take, bool includeInterpretation,
        CancellationToken ct = default, AdminReadingAudience audience = AdminReadingAudience.All, DateTime? asOfUtc = null, AdminReadingReviewFilter? review = null)
    {
        var now = asOfUtc ?? DateTime.UtcNow;
        var query = AdminReadingsQuery(userId, search, audience, now, review);
        var ordered = review?.OldestFirst == true
            ? query.OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
            : query.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id);
        return await ordered.Skip(skip).Take(take)
            .Select(r => new AdminReadingDto
            {
                Id = r.Id, UserId = r.UserId, UserEmail = r.User == null ? null : r.User.Email,
                Question = r.Question,
                HasInterpretation = r.AiInterpretation != null && r.AiInterpretation.Trim() != string.Empty,
                Interpretation = includeInterpretation ? r.AiInterpretation : null,
                SpreadType = r.SpreadType, DeckType = r.DeckType, CreatedAt = r.CreatedAt,
                DeletedFromHistoryAt = r.DeletedFromHistoryAt,
                ExpiresAt = r.UserId == null ? r.CreatedAt + GuestReadingRetention.ContentDuration : null,
                Subscription = r.User == null ? null : new AdminSubscriptionDto
                {
                    Status = r.User.SubscriptionStatus,
                    IsActive = r.User.SubscriptionStatus == SubscriptionStatus.Active
                        && r.User.SubscriptionExpiresAt != null && r.User.SubscriptionExpiresAt > now,
                    ExpiresAt = r.User.SubscriptionExpiresAt
                }
            }).ToListAsync(ct);
    }

    public async Task MarkAdminReadingsViewedAsync(Guid adminId, Guid[] readingIds, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var guestCutoff = now - GuestReadingRetention.ContentDuration;
        // One atomic insert-select: concurrent tabs/retries cannot duplicate receipts,
        // and expired/private content cannot acquire receipts via guessed IDs.
        await _db.Database.ExecuteSqlInterpolatedAsync($@"
            INSERT INTO admin_reading_views (admin_id, reading_id, viewed_at)
            SELECT {adminId}, id, {now} FROM readings
            WHERE id = ANY({readingIds}) AND (
                (user_id IS NOT NULL AND saved_to_history)
                OR (user_id IS NULL AND created_at > {guestCutoff} AND question <> ''))
            ON CONFLICT (admin_id, reading_id) DO NOTHING", ct);
    }

    public Task<AdminReadingInterpretationDto?> GetAdminInterpretationAsync(Guid id, CancellationToken ct = default) =>
        AdminReadingsQuery(null, null).Where(r => r.Id == id)
            .Select(r => new AdminReadingInterpretationDto { Id = r.Id, Interpretation = r.AiInterpretation })
            .SingleOrDefaultAsync(ct);

    private IQueryable<Reading> AdminReadingsQuery(Guid? userId, string? search,
        AdminReadingAudience audience = AdminReadingAudience.All, DateTime? asOfUtc = null, AdminReadingReviewFilter? review = null)
    {
        // Retained content stays available to admins after removal from user history.
        // Guest content expires independently of when the cleanup job next runs.
        var now = asOfUtc ?? DateTime.UtcNow;
        var guestCutoff = now - GuestReadingRetention.ContentDuration;
        var query = _db.Readings.AsNoTracking().Where(r =>
            (r.UserId != null && r.SavedToHistory)
            || (r.UserId == null && r.CreatedAt > guestCutoff && r.Question != string.Empty));
        query = audience switch
        {
            AdminReadingAudience.All => query,
            AdminReadingAudience.Registered => query.Where(r => r.UserId != null),
            AdminReadingAudience.Guests => query.Where(r => r.UserId == null),
            AdminReadingAudience.Subscribers => query.Where(r => r.User != null
                && r.User.SubscriptionStatus == SubscriptionStatus.Active
                && r.User.SubscriptionExpiresAt != null && r.User.SubscriptionExpiresAt > now),
            _ => throw new ArgumentOutOfRangeException(nameof(audience))
        };
        if (review?.UnseenOnly == true)
            query = query.Where(r => !_db.AdminReadingViews.Any(v => v.AdminId == review.AdminId && v.ReadingId == r.Id));
        if (userId.HasValue) query = query.Where(r => r.UserId == userId.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var escaped = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = $"%{escaped}%";
            query = query.Where(r => EF.Functions.ILike(r.Question, pattern, "\\")
                                     || (r.User != null && EF.Functions.ILike(r.User.Email, pattern, "\\")));
        }
        return query;
    }

    public Task<int> CountTodayByUserAsync(Guid userId, CancellationToken ct = default)
    {
        var todayUtc = DateTime.UtcNow.Date;
        var tomorrowUtc = todayUtc.AddDays(1);
        return _db.Readings
            .Where(r => r.UserId == userId
                        && r.CreatedAt >= todayUtc
                        && r.CreatedAt < tomorrowUtc)
            .CountAsync(ct);
    }

    public async Task<bool> AttachGuestAsync(
        Guid id, Guid userId, string question, string? interpretation, CancellationToken ct = default)
    {
        // Claim and store the protected ticket together. The owner may retry, but a
        // second account cannot claim it and removing it from history is permanent.
        var guestCutoff = DateTime.UtcNow - GuestReadingRetention.AccessDuration;
        var updated = await _db.Readings
            .Where(r => r.Id == id && ((r.UserId == null && !r.SavedToHistory && r.CreatedAt > guestCutoff) || r.UserId == userId)
                        && r.DeletedFromHistoryAt == null)
            .ExecuteUpdateAsync(update => update
                .SetProperty(r => r.UserId, userId)
                .SetProperty(r => r.Question, question)
                .SetProperty(r => r.AiInterpretation, interpretation)
                .SetProperty(r => r.SavedToHistory, true), ct);
        if (updated == 1)
            await _db.GuestReadingRegistrations.Where(link => link.ReadingId == id).ExecuteDeleteAsync(ct);
        return updated == 1;
    }

    public Task<int> CountByUserAsync(Guid userId, CancellationToken ct = default)
    {
        return _db.Readings.CountAsync(r => r.UserId == userId, ct);
    }

    public Task<int> CountAsync(CancellationToken ct = default)
    {
        return _db.Readings.CountAsync(ct);
    }

    public Task<int> CountSinceAsync(DateTime fromUtc, CancellationToken ct = default)
    {
        return _db.Readings.CountAsync(r => r.CreatedAt >= fromUtc, ct);
    }

    public async Task<IReadOnlyList<ReadingRetentionDay>> GetReadingRetentionAsync(
        DateOnly fromUtc, DateOnly todayUtc, CancellationToken ct = default)
    {
        var start = fromUtc.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var end = todayUtc.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

        // Bound the initial scan by created_at. Probe (user_id, created_at) for
        // earlier activity and each exact return day. Only aggregates leave PostgreSQL.
        return await _db.Database.SqlQuery<ReadingRetentionDay>($"""
            WITH recent AS (
                SELECT user_id, (MIN(created_at) AT TIME ZONE 'UTC')::date AS first_day
                FROM readings
                WHERE user_id IS NOT NULL AND created_at >= {start} AND created_at < {end}
                GROUP BY user_id
            ), starters AS (
                SELECT r.user_id, r.first_day
                FROM recent r
                JOIN users u ON u.id = r.user_id AND NOT u.is_admin
                WHERE NOT EXISTS (
                    SELECT 1 FROM readings prior
                    WHERE prior.user_id = r.user_id AND prior.created_at < {start}
                )
            )
            SELECT s.first_day AS "Date", COUNT(*)::int AS "Started",
                   CASE WHEN s.first_day + 1 < {todayUtc} THEN
                       COUNT(*) FILTER (WHERE EXISTS (
                           SELECT 1 FROM readings d
                           WHERE d.user_id = s.user_id
                             AND d.created_at >= ((s.first_day + 1)::timestamp AT TIME ZONE 'UTC')
                             AND d.created_at <  ((s.first_day + 2)::timestamp AT TIME ZONE 'UTC')
                       ))::int
                   END AS "ReturnedD1",
                   CASE WHEN s.first_day + 7 < {todayUtc} THEN
                       COUNT(*) FILTER (WHERE EXISTS (
                           SELECT 1 FROM readings d
                           WHERE d.user_id = s.user_id
                             AND d.created_at >= ((s.first_day + 7)::timestamp AT TIME ZONE 'UTC')
                             AND d.created_at <  ((s.first_day + 8)::timestamp AT TIME ZONE 'UTC')
                       ))::int
                   END AS "ReturnedD7"
            FROM starters s
            GROUP BY s.first_day
            ORDER BY s.first_day DESC
            """).ToListAsync(ct);
    }

    public async Task<IReadOnlyList<DateTime>> GetDistinctReadingDatesAsync(
        Guid userId,
        DateTime fromUtc,
        CancellationToken ct = default)
    {
        var dates = await _db.Readings
            .Where(r => r.UserId == userId && r.CreatedAt >= fromUtc)
            .Select(r => r.CreatedAt.Date)
            .Distinct()
            .OrderByDescending(d => d)
            .ToListAsync(ct);
        return dates;
    }
}
