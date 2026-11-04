using Microsoft.AspNetCore.Identity;

namespace ClubApp.Domain;

public class ApplicationUser : IdentityUser
{
    public string? StudyLevel { get; set; }
}
