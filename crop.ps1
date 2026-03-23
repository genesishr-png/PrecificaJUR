Add-Type -AssemblyName System.Drawing
$imgPath = 'C:\Users\genes\.gemini\antigravity\brain\54733797-9f51-4dd2-a325-d03f94ea826f\corporate_eye_logo_1774291484349.png'
$outPath = 'C:\Users\genes\.gemini\antigravity\scratch\precificacao-juridica-v3\eye_logo_sem_texto.png'

$img = [System.Drawing.Image]::FromFile($imgPath)
$startY = [math]::Floor($img.Height * 0.22)
$endY = [math]::Floor($img.Height * 0.63)
$newHeight = $endY - $startY

$bmp = New-Object System.Drawing.Bitmap($img.Width, $newHeight)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::White)
$rectSource = New-Object System.Drawing.Rectangle(0, $startY, $img.Width, $newHeight)
$rectDest = New-Object System.Drawing.Rectangle(0, 0, $img.Width, $newHeight)
$g.DrawImage($img, $rectDest, $rectSource, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()
$img.Dispose()
$bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
