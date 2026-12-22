using Npgsql;
using SokagimdakiSorun.Platform.Persistence;

namespace SokagimdakiSorun.IntegrationTests.Database;

/// <summary>Bulut sağlayıcısının verdiği <c>postgresql://</c> adresinin Npgsql biçimine çevrilmesi (WS-11). Veritabanı gerektirmez.</summary>
public sealed class ConnectionStringTests
{
    [Theory]
    [InlineData("postgresql://app:s3cret@dpg-abc-a/demo", 5432, "s3cret")]
    [InlineData("postgres://app:s3cret@dpg-abc-a:6543/demo", 6543, "s3cret")]
    [InlineData("postgresql://app:p%40ss%3Bw%2Frd@dpg-abc-a/demo", 5432, "p@ss;w/rd")]
    public void Url_form_is_converted_to_npgsql_form(string url, int port, string password)
    {
        var parsed = new NpgsqlConnectionStringBuilder(PersistenceServiceCollectionExtensions.NormalizeConnectionString(url));

        Assert.Equal(("dpg-abc-a", port, "app", password, "demo"),
            (parsed.Host, parsed.Port, parsed.Username, parsed.Password, parsed.Database));
    }

    [Fact]
    public void Key_value_form_is_returned_unchanged()
    {
        const string value = "Host=localhost;Port=54318;Database=x;Username=y;Password=z";

        Assert.Same(value, PersistenceServiceCollectionExtensions.NormalizeConnectionString(value));
    }

    [Theory]
    [InlineData("postgresql://dpg-abc-a/demo?password=GIZLI-PAROLA")]
    [InlineData("postgresql://app:GIZLI-PAROLA@dpg-abc-a")]
    public void Unusable_url_is_rejected_without_leaking_it(string url)
    {
        var error = Assert.Throws<InvalidOperationException>(() => PersistenceServiceCollectionExtensions.NormalizeConnectionString(url));

        Assert.DoesNotContain("GIZLI", error.Message, StringComparison.Ordinal);
    }
}
