# API imajı (WS-11, ADR-0007). Bağlam: depo kökü. Panel imajı: web/Dockerfile.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY src/ src/
# OpenAPI anlık görüntüsü depoda üretilir ve CI'da denetlenir; imaj derlemesi onu yeniden yazmaz.
RUN dotnet publish src/SokagimdakiSorun.Api -c Release -o /app -p:OpenApiGenerateDocuments=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
# Render varsayılan olarak 10000 portunu bekler.
ENV ASPNETCORE_HTTP_PORTS=10000 Media__RootPath=/data/media
RUN mkdir -p /data/media && chown -R $APP_UID /data
USER $APP_UID
EXPOSE 10000
ENTRYPOINT ["dotnet", "SokagimdakiSorun.Api.dll"]
