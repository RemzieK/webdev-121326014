using ClubApp.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace ClubApp.Infrastructure.Data;

public static class DbSeeder
{
    public static async Task SeedAsync(AppDbContext context, UserManager<ApplicationUser> userManager)
    {
        await context.Database.EnsureCreatedAsync();

        if (await context.Users.AnyAsync() || await context.Clubs.AnyAsync() || await context.Events.AnyAsync())
        {
            return; // Already seeded
        }

        // 1. Create Club Owner
        var owner = new ApplicationUser
        {
            UserName = "owner@uniclubs.test",
            Email = "owner@uniclubs.test",
            EmailConfirmed = true,
            StudyLevel = "Faculty"
        };
        var ownerResult = await userManager.CreateAsync(owner, "OwnerPassword123!");
        if (!ownerResult.Succeeded)
        {
            throw new Exception("Failed to seed club owner: " + string.Join(", ", ownerResult.Errors.Select(e => e.Description)));
        }

        // 2. Create Student
        var student = new ApplicationUser
        {
            UserName = "student@uniclubs.test",
            Email = "student@uniclubs.test",
            EmailConfirmed = true,
            StudyLevel = "Undergraduate"
        };
        var studentResult = await userManager.CreateAsync(student, "StudentPassword123!");
        if (!studentResult.Succeeded)
        {
            throw new Exception("Failed to seed student: " + string.Join(", ", studentResult.Errors.Select(e => e.Description)));
        }

        // 3. Create Clubs owned by the owner
        var club1 = new Club
        {
            Name = "Coding Club",
            Description = "A club for software enthusiasts and developers.",
            OwnerId = owner.Id
        };

        var club2 = new Club
        {
            Name = "Chess Club",
            Description = "Strategy, tactics, and friendly matches.",
            OwnerId = owner.Id
        };

        context.Clubs.AddRange(club1, club2);
        await context.SaveChangesAsync();

        // 4. Create Three Events with dates relative to today
        var today = DateTime.UtcNow.Date;
        var events = new List<Event>
        {
            new Event
            {
                ClubId = club1.Id,
                Name = "Introduction to C#",
                Description = "Learn the basics of C# and .NET development.",
                Date = today.AddDays(1),
                Day = today.AddDays(1).DayOfWeek.ToString(),
                Time = "18:00",
                Room = "Room 101",
                MaximumCapacity = 30,
                IsPublished = true
            },
            new Event
            {
                ClubId = club1.Id,
                Name = "Advanced Algorithms Workshop",
                Description = "Deep dive into advanced algorithms and data structures.",
                Date = today.AddDays(3),
                Day = today.AddDays(3).DayOfWeek.ToString(),
                Time = "17:30",
                Room = "Room 202",
                MaximumCapacity = 2, // Capacity 2 to test "full" later
                IsPublished = true
            },
            new Event
            {
                ClubId = club2.Id,
                Name = "Rapid Chess Tournament",
                Description = "Fast-paced chess games for all skill levels.",
                Date = today.AddDays(5),
                Day = today.AddDays(5).DayOfWeek.ToString(),
                Time = "19:00",
                Room = "Hall B",
                MaximumCapacity = 16,
                IsPublished = true
            }
        };

        context.Events.AddRange(events);
        await context.SaveChangesAsync();
    }
}
