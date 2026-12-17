# Upload the Revit Material Library's original maps (the downloads) to Cloudflare R2.
# Thumbnails and previews are not uploaded: they ship with the website.
#
# Needs rclone (https://rclone.org) with a remote called "r2" set up for your
# Cloudflare account (see README > Revit Material Library > Cloudflare R2).
# Only new or changed files are uploaded; files deleted locally are removed
# from the bucket too, so the bucket always matches these folders.
#
#   powershell -File scripts/sync-r2.ps1
#   powershell -File scripts/sync-r2.ps1 -DryRun      # show what would change

param(
  [string]$Bucket = "hth-material-library",
  [string]$Textures = "$PSScriptRoot\..\..\..\..\_BIM\Textures",
  [switch]$DryRun
)

# Browsers keep each file for a year, so repeat visits don't count as R2 reads.
# Safe because every build changes the ?v= tag on the site's links.
$flags = @("--progress", "--transfers", "8", "--checksum",
           "--header-upload", "Cache-Control: public, max-age=31536000, immutable")
if ($DryRun) { $flags += "--dry-run" }

Write-Host "Originals  -> r2:$Bucket/maps"
rclone sync (Resolve-Path $Textures) "r2:$Bucket/maps" @flags --exclude "*.zip"
Write-Host "Done. Commit public/revit-material-library/materials.json and push so the site picks up the new list."
