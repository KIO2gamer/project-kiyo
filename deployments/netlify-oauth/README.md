# Discord OAuth2 Callback Service

This is a Netlify-hosted service that handles Discord OAuth2 callbacks for the YouTube subscriber role Discord bot feature.

## 🚀 Quick Deploy to Netlify

### Option 1: Deploy via Netlify CLI

From the repository root in PowerShell:

```powershell
cd deployments\netlify-oauth
npm ci
npx netlify login
npx netlify init
npx netlify deploy
```

Verify the draft deploy and configuration, then publish with `npx netlify deploy --prod`. The checked-in `netlify.toml` configures the publish and functions directories. Do not use manual drag-and-drop deployment because it does not build the functions.

### Option 2: Git integration

Connect this repository to Netlify and set:

-   **Base directory:** `deployments/netlify-oauth`
-   **Build command:** `npm run build`
-   **Publish directory:** `public`
-   **Functions directory:** `netlify/functions`

Do not use manual drag-and-drop deployment; the Netlify Functions must be built and deployed with the site.

## 🔧 Environment Variables

Set these environment variables in your Netlify site settings:

```env
DISCORD_CLIENT_ID=your_discord_client_id_here
DISCORD_CLIENT_SECRET=your_discord_client_secret_here
DISCORD_REDIRECT_URI=https://your-netlify-site.netlify.app/callback
MONGODB_URL=your_mongodb_connection_string_here
OAUTH_STATE_SECRET=the_same_random_secret_used_by_the_bot
```

Set these in Netlify's environment variable settings. Do not put `DISCORD_TOKEN` in Netlify. The bot itself needs `DISCORD_TOKEN`, `CLIENTID`, `MONGODB_URL`, `YOUTUBE_API_KEY`, and the OAuth variables, with `USE_LOCAL_OAUTH=false`. `CLIENTID` and `DISCORD_CLIENT_ID` should refer to the same Discord application.

## 📋 Setup Steps

### 1. Deploy to Netlify

Deploy this service to Netlify using one of the methods above.

### 2. Get Your Netlify URL

After deployment, you'll get a URL like: `https://your-site-name.netlify.app`

### 3. Update Discord Application

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Select your bot application
3. Go to **OAuth2** → **General**
4. Update the redirect URI to: `https://your-netlify-site.netlify.app/callback`

### 4. Update Bot Configuration

In your Discord bot's `.env` file, update:

```env
DISCORD_REDIRECT_URI=https://your-netlify-site.netlify.app/callback
```

### 5. Set Netlify Environment Variables

In your Netlify site dashboard:

1. Go to **Site settings** → **Environment variables**
2. Add all the required environment variables listed above

### 6. Migrate existing token storage indexes

The callback stores tokens by user and guild. The default MongoDB collection name for this model is `tempoauth2`. For a database used by the previous callback version, inspect its indexes, remove the old unique `userId_1` index, and add the compound index before deploying:

```javascript
db.tempoauth2.getIndexes();
db.tempoauth2.dropIndex("userId_1");
db.tempoauth2.createIndex({ userId: 1, guildId: 1 }, { unique: true });
```

If your app uses a custom collection name, use that collection instead. Do not drop the collection or its TTL index.

## 🔗 Endpoints

-   `GET /` - Service information page
-   `GET /callback` - OAuth2 callback handler (main endpoint)
-   `GET /health` - Health check endpoint

## 🛠 Local Development

To test locally:

```bash
cd deployments/netlify-oauth
npm ci
npm run dev
```

This will start a local development server at `http://localhost:8888`

## 🔒 Security Features

-   **Signed OAuth state** with HMAC verification and expiry
-   **Discord account binding** to the user who started authorization
-   **Guild-scoped token storage**
-   **HTML escaping** for provider-controlled values rendered in callback pages
-   **Temporary token storage** (auto-expires after 1 hour)
-   **Error handling** for all OAuth2 flow scenarios
-   **Input validation** for all parameters
-   **Secure MongoDB connection** with connection pooling

## 📊 How It Works

1. **User Authorization**: User clicks OAuth2 link in Discord bot
2. **Discord Redirect**: Discord redirects to `/callback` with authorization code
3. **Token Exchange**: Service exchanges code for access token
4. **User Data Fetch**: Service fetches user info and connections
5. **Token Storage**: Access token stored temporarily in MongoDB
6. **User Feedback**: User sees success/error page and returns to Discord
7. **Bot Verification**: Bot uses stored token to verify YouTube channel

## 🎨 Features

-   **Beautiful UI**: Modern, responsive design with glassmorphism effects
-   **User-Friendly**: Clear success, warning, and error pages
-   **Mobile Responsive**: Works on all device sizes
-   **Fast Performance**: Serverless functions with edge deployment
-   **Reliable**: Built on Netlify's robust infrastructure

## 🔍 Monitoring

-   Check service status at: `https://your-netlify-site.netlify.app/health`
-   Monitor function logs in Netlify dashboard
-   View real-time analytics in Netlify

## 🆘 Troubleshooting

### Common Issues

1. **"Invalid redirect URI"**

    - Ensure the redirect URI in Discord matches your Netlify URL exactly
    - Include `/callback` at the end

2. **"Environment variables not found"**

    - Check Netlify site settings → Environment variables
    - Redeploy after adding variables

3. **"MongoDB connection failed"**

    - Verify MongoDB connection string is correct
    - Configure MongoDB network access for Netlify; avoid broad IP allowlists unless your hosting plan requires them and you understand the exposure

4. **Function timeout**
    - Netlify functions have a 10-second timeout on free tier
    - Consider upgrading if needed

### Debug Steps

1. Check Netlify function logs
2. Test `/health` endpoint
3. Verify environment variables are set
4. Test OAuth2 flow step by step

## 📈 Scaling

This service is designed to handle:

-   **High traffic**: Serverless functions auto-scale
-   **Global users**: Edge deployment for low latency
-   **Concurrent requests**: MongoDB connection pooling
-   **Error recovery**: Comprehensive error handling

Perfect for Discord bots with thousands of users! 🚀
