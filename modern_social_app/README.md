# Orbit — Modern Mini Social Platform

A classy, responsive social-media starter project built with HTML, CSS, JavaScript, Express and SQLite.

## Features
- Sign up, log in and log out
- User profiles with editable name, username, bio and avatar URL
- Create and delete your own posts
- Like/unlike posts
- Comment on posts
- Follow/unfollow people
- Discover people and view a personalized feed
- SQLite database for users, posts, comments, likes and followers
- Responsive layout for desktop and mobile

## Requirements
- Node.js 18 or newer
- npm

## Run locally
1. Extract the ZIP.
2. Open a terminal in the extracted `modern_social_app` folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Copy `.env.example` to `.env` and change `JWT_SECRET` to a long random value.
5. Start the app:
   ```bash
   npm start
   ```
6. Visit http://localhost:3000

The SQLite database is created automatically at `data/orbit.db` on first launch.

## Notes
- This is a learning/demo project, not a production-ready social network.
- For production, add rate limiting, email verification, password reset, stronger validation, moderation/reporting, secure deployment configuration and automated tests.
- Never commit your `.env` file or expose your JWT secret.
