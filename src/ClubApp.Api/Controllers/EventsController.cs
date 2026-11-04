using ClubApp.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ClubApp.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/events")]
public class EventsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ILogger<EventsController> _logger;

    public EventsController(AppDbContext context, ILogger<EventsController> logger)
    {
        _context = context;
        _logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> GetUpcomingEvents()
    {
        try
        {
            var today = DateTime.UtcNow.Date;
            var events = await _context.Events
                .Where(e => e.IsPublished && e.Date >= today)
                .OrderBy(e => e.Date)
                .ThenBy(e => e.Time)
                .Select(e => new
                {
                    e.Id,
                    ClubName = e.Club != null ? e.Club.Name : string.Empty,
                    e.Name,
                    e.Description,
                    Date = e.Date,
                    e.Day,
                    e.Time,
                    e.Room,
                    e.MaximumCapacity,
                    AvailablePlaces = e.MaximumCapacity - _context.Registrations.Count(r => r.EventId == e.Id)
                })
                .ToListAsync();

            return Ok(events);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to load upcoming events");
            return StatusCode(500, new { message = "Failed to load events. Please retry." });
        }
    }
}
