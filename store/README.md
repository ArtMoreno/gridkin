# Microsoft Store submission

GridKin uses an MSIX package for Microsoft Store distribution. Microsoft signs
the package during Store submission, so no paid signing certificate is required
for the Store build.

This directory contains no Partner Center credentials or secrets.

## Required Partner Center values

Open the GridKin product in Partner Center, then go to **Product management →
Product identity** and copy these values exactly:

- Package/Identity/Name
- Package/Identity/Publisher
- Publisher display name

The reserved product name, `GridKin`, is the Store display name. It is not a
substitute for the package identity values above.

## Build

Build the release executable first:

```powershell
npm run desktop:build
```

Then create the unsigned Store package:

```powershell
.\store\build-msix.ps1 `
  -PackageName '<Package/Identity/Name>' `
  -Publisher '<Package/Identity/Publisher>' `
  -PublisherDisplayName '<Publisher display name>'
```

The output is written to `store/out/GridKin_0.3.0.0_x64.msix`. The output
directory is ignored by Git.

Do not add a self-signed development certificate to the Store submission.
Partner Center validates the reserved identity and signs the accepted package.

## Partner Center checklist

1. Select free pricing and the desired markets.
2. Upload the generated x64 MSIX package.
3. Complete the age-rating questionnaire.
4. Use the listing copy in `listing/en-US.md`.
5. Upload `assets/screenshot-01-year-overview.png`.
6. Set the privacy URL to `https://artmoreno.github.io/gridkin/privacy.html`.
7. Set support to `https://github.com/ArtMoreno/gridkin/issues`.
8. Submit for certification.

Microsoft documentation:

- [Distribute a Win32 app through the Microsoft Store](https://learn.microsoft.com/windows/apps/distribute-through-store/how-to-distribute-your-win32-app-through-microsoft-store)
- [Upload MSIX packages](https://learn.microsoft.com/windows/apps/publish/publish-your-app/msix/upload-app-packages)
- [MSIX package signing](https://learn.microsoft.com/windows/msix/package/signing-package-overview)
