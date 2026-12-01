namespace ParkingManagement.SharedKernel.Contracts;

public interface ICurrentUser
{
    int? UserId { get; }
    string? Email { get; }
    /// <summary>Họ tên trong token (claim "name"); null với token cũ hoặc ngoài request.</summary>
    string? DisplayName => null;
    IReadOnlyList<string> Roles { get; }
    int? OwnerProfileId { get; }
    bool IsAuthenticated { get; }
    IReadOnlyList<int> ParkingLotIds => [];
}
