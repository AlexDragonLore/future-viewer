using FutureViewer.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FutureViewer.Infrastructure.Persistence.Configurations;

public sealed class GuestReadingRegistrationConfiguration : IEntityTypeConfiguration<GuestReadingRegistration>
{
    public void Configure(EntityTypeBuilder<GuestReadingRegistration> b)
    {
        b.ToTable("guest_reading_registrations");
        b.HasKey(x => x.ReadingId);
        b.Property(x => x.ReadingId).HasColumnName("reading_id").ValueGeneratedNever();
        b.Property(x => x.UserId).HasColumnName("user_id");
        b.Property(x => x.ExpiresAt).HasColumnName("expires_at");
        b.HasIndex(x => x.UserId).IsUnique();
        b.HasIndex(x => x.ExpiresAt);
        b.HasOne<Reading>().WithMany().HasForeignKey(x => x.ReadingId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
