import config
import html
import requests
from datetime import datetime

def _home_url():
    return config.SITE_URL + "/"


def _og_image_url():
    image = config.DEFAULT_OG_IMAGE
    if image.startswith("http://") or image.startswith("https://"):
        return image
    return config.SITE_URL + image


def generate_homepage_from_posts(posts):
    html_posts = []
    guest_posts = []

    template = open(config.HOME_TEMPLATE_PATH, "r").read()

    for post in posts:
        print(f"post \"{post['title']}\" added")
        temp = config.POST_TEMPLATE
        temp = temp.replace("<PATH>", f"posts/{post['path'].replace('.md', '.html')}")
        temp = temp.replace("<TITLE>", f"{post['title']}")
        temp = temp.replace("<DATE>", f"{post['formatted_date']}")
        temp = temp.replace("<DESCRIPTION>", f"{post['description']}")
        html_posts.append(temp)

    template = template.replace("<!--POSTS-->", "".join(html_posts))

    template = template.replace("<SITE_NAME>", html.escape(config.SITE_NAME))
    template = template.replace("<META_DESCRIPTION>", html.escape(config.SITE_DESCRIPTION))
    template = template.replace("<META_KEYWORDS>", html.escape(", ".join(config.DEFAULT_KEYWORDS)))
    template = template.replace("<META_AUTHOR>", html.escape(config.DEFAULT_AUTHOR))
    template = template.replace("<CANONICAL_URL>", html.escape(_home_url()))
    template = template.replace("<OG_TITLE>", html.escape(config.SITE_NAME))
    template = template.replace("<OG_DESCRIPTION>", html.escape(config.SITE_DESCRIPTION))
    template = template.replace("<OG_URL>", html.escape(_home_url()))
    template = template.replace("<OG_IMAGE>", html.escape(_og_image_url()))
    template = template.replace("<OG_SITE_NAME>", html.escape(config.SITE_NAME))
    template = template.replace("<OG_TYPE>", "website")
    template = template.replace("<TWITTER_TITLE>", html.escape(config.SITE_NAME))
    template = template.replace("<TWITTER_DESCRIPTION>", html.escape(config.SITE_DESCRIPTION))
    template = template.replace("<TWITTER_IMAGE>", html.escape(_og_image_url()))
    template = template.replace("<RSS_URL>", html.escape(config.SITE_URL + "/" + config.RSS_PATH.replace("./", "")))

    template = template.replace("<GUESTBOOK_URL>", html.escape(config.GUESTBOOK_URL + "/submit"))


    # guestbook fill
    try:
        req = requests.get(config.GUESTBOOK_URL + "/guestbook", timeout=10)
        req.raise_for_status()

        guest_writes = req.json()

        # if no writes
        if len(guest_writes) == 0:
            template = template.replace("<!--GUESTBOOK_ENTRIES-->", """<p>no messages yet!</p>""")
        else:
            for comment in guest_writes:
                username = comment["name"]
                date = comment["date"]
                pretty_date = datetime.strptime(date, "%Y-%m-%d %H:%M:%S").strftime("%B %-d, %Y")
                message = comment["message"]

                temp = config.GUESTBOOK_TEMPLATE
                temp = temp.replace("<USERNAME>", html.escape(username))
                temp = temp.replace("<DATE>", html.escape(pretty_date))
                temp = temp.replace("<MESSAGE>", html.escape(message))

                guest_posts.append(temp)

            template = template.replace("<!--GUESTBOOK_ENTRIES-->", "".join(guest_posts))
    except Exception as e:
        print(f"ERROR: couldn\'t fetch guestbook messages! {e}")
        template = template.replace("<!--GUESTBOOK_ENTRIES-->", """<p>no messages yet!</p>""")

    open(config.OUT_HOME_PATH, "w+").write(template)

    print(f"{len(html_posts)} post(s) added sucessfully!")
