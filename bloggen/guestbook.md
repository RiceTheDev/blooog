# guestbook and post comments
the guestbook and post comments work by using an api connected to a database, really simple stuff.
simple overview of my current api:

### routes:
#### `/submit` (POST) - submit a guestbook write or a post via HTML form.
```
form inputs:

type: type of comment, "comment" or "guestbook"
name: username for the comment (max len: 40)
message: content of the comment (max len: 2000)
post: post name, only used if type is comment, to specify the post
```

#### `/guestbook` (GET) - returns all guestbooks comments using json

#### `/comments` (GET) - returns all comments using json

#### `/admin` (GET) - admin dashboard for approving comments

### my implementation of the api
im running this api using a cloudflare worker and for the database, cloudflare d1, everyting in the free tier,
my implementation of this shitty api can be found [here!](github.com/RiceTheDev/blooog/blob/master/bloggen/EXAMPLE_GUESTBOOK_WORKER.js)
i am using the d1 database and rate limiter bindings and a few environment variables:
```
ADMIN_USER      - user for the admin dashboard
ADMIN_PASSWORD  - password for the admin dashboard
DISCORD_WEBHOOK - a discord webhook for notifying new posts
GH_TOKEN        - github pat token for triggering a workflow 
```

### workflows??
as you probably seen by now, the blog is static, and needs to update its html code when new posts are sent, and so i created a workflow, so i dont need to generate and commit every time.
github offers free ci/cd and a rest api for triggering them, so i used it, its quite simple, just need a api key, that can be set using env vars.

### how do i set up my own api?
you can copy my code and example code, but could be very tedious setting it up, so if you have the time, write your own api.

#### "what if dont want to make my own?"

there is no such problem my friend! you can follow a youtube guide on how to create a worker and a d1 database, after that, you just bind the d1 and a rate limiter to the worker! <br>should look like this:

<img width="906" height="242" alt="image" src="https://github.com/user-attachments/assets/c2ecb344-8471-40ce-a9a2-aa31783cec76" />

then, your environment variables (caution, dont leak em!) should look like this:

<img width="896" height="302" alt="image" src="https://github.com/user-attachments/assets/76db6627-b884-4514-9637-20af61066a4b" />

#### "X isnt working" or "im getting error X"
its probably my code's fault, hit me up on discord (@raic.e), and i can help you! (i hope so)
