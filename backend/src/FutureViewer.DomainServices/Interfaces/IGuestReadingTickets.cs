using FutureViewer.DomainServices.DTOs;

namespace FutureViewer.DomainServices.Interfaces;

public interface IGuestReadingTickets
{
    Guid? TryReadId(string ticket);
    GuestReadingContinuation CreateContinuation(ReadingResult reading);
}
