namespace ClubApp.Domain;

public class Event
{
    public int Id { get; set; }
    public int ClubId { get; set; }
    public Club? Club { get; set; }

    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public DateTime Date { get; set; }
    public string Day { get; set; } = string.Empty;
    public string Time { get; set; } = string.Empty;
    public string Room { get; set; } = string.Empty;
    public int MaximumCapacity { get; set; }
    public bool IsPublished { get; set; } = true;

    public ICollection<Registration> Registrations { get; set; } = new List<Registration>();
}
