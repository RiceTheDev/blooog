import requests

req = requests.get("https://blog.raice.workers.dev/guestbook")
for i in req.json():
    print(i["name"])