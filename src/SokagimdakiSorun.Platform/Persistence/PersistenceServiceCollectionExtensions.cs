using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace SokagimdakiSorun.Platform.Persistence;

/// <summary>Modül <c>DbContext</c>'lerinin kaydı (rehber: docs/guides/ADDING_A_MODULE_DBCONTEXT.md).</summary>
public static class PersistenceServiceCollectionExtensions
{
    /// <summary>
    /// <typeparamref name="TContext"/>'i Npgsql ile kaydeder. Bağlantı dizesi bağlam ilk oluşturulduğunda
    /// <c>ConnectionStrings:Default</c>'tan okunur; böylece kayıt sırasında (ör. build-zamanı OpenAPI üretimi)
    /// veritabanına bağlanılmaz. Bağlam, açılış migration'ı listesine de eklenir.
    /// </summary>
    public static IServiceCollection AddModuleDbContext<TContext>(this IServiceCollection services)
        where TContext : ModuleDbContext
    {
        ArgumentNullException.ThrowIfNull(services);

        services.AddDbContext<TContext>((provider, options) =>
            options.UseNpgsql(GetRequiredConnectionString(provider.GetRequiredService<IConfiguration>())));
        services.AddSingleton(new ModuleDbContextRegistration(typeof(TContext)));

        return services;
    }

    internal static string GetRequiredConnectionString(IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(DatabaseOptions.ConnectionStringName);
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                $"Veritabanı bağlantı dizesi tanımlı değil: ConnectionStrings__{DatabaseOptions.ConnectionStringName} ortam değişkenini ayarlayın.");
        }

        return NormalizeConnectionString(connectionString);
    }

    /// <summary>
    /// Bulut sağlayıcıları (Render) bağlantıyı <c>postgresql://kullanıcı:parola@host[:port]/veritabanı</c> adresi olarak verir;
    /// Npgsql yalnızca anahtar-değer biçimini kabul eder. Adres biçimi çevrilir, anahtar-değer biçimi olduğu gibi döner.
    /// Hata mesajı adresi içermez (parola sızmasın).
    /// </summary>
    internal static string NormalizeConnectionString(string connectionString)
    {
        if (!connectionString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
            && !connectionString.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return connectionString;
        }

        if (!Uri.TryCreate(connectionString, UriKind.Absolute, out var uri)
            || uri.UserInfo.Split(':', 2) is not [{ Length: > 0 } user, var password]
            || uri.AbsolutePath.Trim('/') is not { Length: > 0 } database)
        {
            throw new InvalidOperationException(
                "Veritabanı adresi çözülemedi; beklenen biçim: postgresql://kullanıcı:parola@host[:port]/veritabanı.");
        }

        return new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : NpgsqlConnection.DefaultPort,
            Username = Uri.UnescapeDataString(user),
            Password = Uri.UnescapeDataString(password),
            Database = Uri.UnescapeDataString(database),
        }.ConnectionString;
    }
}
