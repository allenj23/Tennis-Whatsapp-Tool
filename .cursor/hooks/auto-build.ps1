# Cursor sessionEnd hook: automatically build the release package
# when any source files have changed during this chat session.
# The ready package lands in dist\WhatsApp-Campaign-Tool\

$ErrorActionPreference = "Stop"

# Read and discard stdin (required so the hook process doesn't block)
try { $null = [Console]::In.ReadToEnd() } catch {}

# Check whether any relevant files were modified
$changed = & git status --porcelain src public package.json package-lock.json 2>&1
if (-not $changed) {
    Write-Host "[auto-build] No source changes — skipping build."
    exit 0
}

Write-Host ""
Write-Host "========================================="
Write-Host "  Auto-building release package..."
Write-Host "========================================="
Write-Host ""

# Run the full release build from the project root
& npm run build:release
$code = $LASTEXITCODE

if ($code -eq 0) {
    Write-Host ""
    Write-Host "========================================="
    Write-Host "  Build complete!"
    Write-Host "  Package is ready in: dist\WhatsApp-Campaign-Tool\"
    Write-Host "  Copy that folder to the receptionist's PC and run Install.bat"
    Write-Host "========================================="
    Write-Host ""
} else {
    Write-Host ""
    Write-Host "[auto-build] Build failed with exit code $code"
    Write-Host ""
}

exit $code
