Set objShell = CreateObject("WScript.Shell")
objShell.CurrentDirectory = "c:\Users\User\OneDrive\Desktop\booking.com"
objShell.Run "npm start", 0, False
WScript.Sleep 2000
objShell.Run "http://127.0.0.1:3000", 1, False
