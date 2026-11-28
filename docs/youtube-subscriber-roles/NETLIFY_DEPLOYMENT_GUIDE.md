# 🚀 Netlify Deployment Guide for OAuth2 Callback

This guide will help you deploy the OAuth2 callback service to Netlify, making it accessible to users worldwide.

## 🎯 Why Netlify?

-   **Free hosting** for the OAuth2 callback service
-   **Global CDN** for fast access worldwide
-   **Automatic HTTPS** for secure OAuth2 flows
-   **Serverless functions** that scale automatically
-   **Easy deployment** with Netlify CLI or Git integration

## 📋 Prerequisites

1. **Netlify Account**: Sign up at [netlify.com](https://netlify.com) (free)
2. **Discord Application**: Your bot application in Discord Developer Portal
3. **MongoDB Database**: Your existing MongoDB connection (same as bot)

## 🚀 Deployment Options

### Option 1: Netlify CLI

From the repository root in PowerShell:

```powershell
cd deployments\netlify-oauth
npm ci
npx netlify login
npx netlify init
npx netlify deploy
```

Verify the draft deploy and configuration, then publish with `npx netlify deploy --prod`.

### Option 2: Git integration

Connect this repository to Netlify and set:

-   **Base directory:** `deployments/netlify-oauth`
-   **Build command:** `npm run build`
-   **Publish directory:** `public`
-   **Functions directory:** `netlify/functions`

Do not use a manual drag-and-drop deploy; the Netlify Functions must be built and deployed with the site.

## ⚙️ Configuration

### 1. Set Environment Variables in Netlify

Go to your Netlify site dashboard → Site settings → Environment variables:

```env
DISCORD_CLIENT_ID=your_discord_client_id_here
DISCORD_CLIENT_SECRET=your_discord_client_secret_here
DISCORD_REDIRECT_URI=https://your-netlify-site.netlify.app/callback
MONGODB_URL=your_mongodb_connection_string_here
OAUTH_STATE_SECRET=the_same_random_secret_used_by_the_bot
```

Set these in Netlify's environment variable settings, not in source control. The redirect URI must match the Discord Developer Portal and bot `.env` exactly. Never add `DISCORD_TOKEN` to Netlify; the callback does not need the bot token.

Generate a secret locally, then set the same value in Netlify and the bot's `.env`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### 2. Update Discord Application

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Select your bot application
3. Go to **OAuth2** → **General**
4. Update the redirect URI to: `https://your-netlify-site.netlify.app/callback`
5. Save changes

### 3. Update Your Bot Configuration

In your Discord bot's `.env` file:

```env
# OAuth2 Configuration
DISCORD_CLIENT_ID=your_discord_client_id_here
DISCORD_CLIENT_SECRET=your_discord_client_secret_here
DISCORD_REDIRECT_URI=https://your-netlify-site.netlify.app/callback
USE_LOCAL_OAUTH=false
OAUTH_STATE_SECRET=the_same_random_secret_used_by_netlify

# YouTube API
YOUTUBE_API_KEY=your_youtube_api_key_here
```

The bot also needs its normal `DISCORD_TOKEN`, `CLIENTID`, and `MONGODB_URL` settings. Keep `CLIENTID` and `DISCORD_CLIENT_ID` set to the same Discord application's client ID.

### Existing MongoDB deployments

The callback stores one temporary token per user and guild, matching the bot's schema. The default MongoDB collection name for this model is `tempoauth2`. If it was created by the older Netlify callback, inspect its indexes, then remove the old unique `userId_1` index and create the compound index below before deploying:

```javascript
db.tempoauth2.getIndexes();
db.tempoauth2.dropIndex("userId_1");
db.tempoauth2.createIndex({ userId: 1, guildId: 1 }, { unique: true });
```

If your app uses a custom collection name, use that collection instead. Do not drop the collection or its TTL index.

## 🧪 Testing Your Deployment

### 1. Check Service Health

Visit: `https://your-netlify-site.netlify.app/health`

You should see:

```json
{
    "status": "OK",
    "timestamp": "2025-01-16T...",
    "service": "Discord OAuth2 Callback Handler",
    "version": "1.0.0"
}
```

### 2. Test the Main Page

Visit: `https://your-netlify-site.netlify.app`

You should see a beautiful landing page with service information.

### 3. Test OAuth2 Flow

1. Start the bot with its Netlify callback URL and matching state secret
2. Run `/test_yt_setup` to verify configuration
3. Try `/get_yt_sub_role` in a test server and confirm the same user and guild finish verification

## 🔧 Troubleshooting

### Common Issues

1. **"Invalid redirect URI" error**:

    ```
    ❌ Problem: Discord redirect URI doesn't match
    ✅ Solution: Ensure Discord app redirect URI exactly matches your Netlify URL
    ```

2. **"Environment variables not found"**:

    ```
    ❌ Problem: Netlify environment variables not set
    ✅ Solution: Check Site settings → Environment variables in Netlify dashboard
    ```

3. **"MongoDB connection failed"**:

    ```
    ❌ Problem: MongoDB connection string incorrect or network blocked
    ✅ Solution: Verify the connection string and configure MongoDB network access for your Netlify deployment. Avoid broad IP allowlists unless your hosting plan requires them and you understand the exposure.
    ```

4. **Function timeout**:
    ```
    ❌ Problem: Netlify function timeout (10s on free tier)
    ✅ Solution: Optimize database queries or upgrade Netlify plan
    ```

### Debug Steps

1. **Check Netlify Function Logs**:

    - Go to Netlify dashboard → Functions tab
    - Click on your function to see logs

2. **Test Endpoints**:

    ```bash
    curl https://your-netlify-site.netlify.app/health
    ```

3. **Verify Environment Variables**:
    - Check if all required variables are set in Netlify
    - Redeploy after adding variables

## 🎨 Customization

### Custom Domain (Optional)

1. **Buy a domain** or use an existing one
2. **In Netlify dashboard**:
    - Go to Site settings → Domain management
    - Add custom domain
    - Follow DNS configuration instructions
3. **Update configurations**:
    - Update Discord redirect URI to use your custom domain
    - Update bot's `.env` file

### Styling

The callback pages use modern glassmorphism design. To customize:

1. Edit `netlify-oauth/netlify/functions/callback.js`
2. Modify the CSS in the `generateSuccessPage`, `generateWarningPage`, and `generateErrorPage` functions
3. Redeploy to Netlify

## 📊 Monitoring

### Netlify Analytics

-   **Function invocations**: Monitor OAuth2 callback usage
-   **Error rates**: Track failed authentications
-   **Performance**: Monitor response times

### MongoDB Monitoring

-   **Connection pooling**: Netlify functions reuse connections
-   **Token cleanup**: Automatic cleanup after 1 hour
-   **Storage usage**: Monitor temporary token storage

## 🔒 Security Best Practices

### Implemented by the callback

-   ✅ **Signed OAuth state**: HMAC signature, expiry, user, and guild are checked before exchanging the code
-   ✅ **Account binding**: The Discord account returned by OAuth must match the user in the signed state
-   ✅ **HTML escaping**: Provider errors and connection names are escaped before rendering
-   ✅ **Token expiration**: 1-hour auto-cleanup
-   ✅ **Guild-scoped storage**: Temporary tokens are stored by user and guild
-   ✅ **Error handling**: Callback responses avoid exposing credentials

### Additional Recommendations

1. **Monitor logs** regularly for suspicious activity
2. **Rotate secrets** periodically (Discord client secret)
3. **Use MongoDB Atlas** with IP whitelisting when possible
4. **Enable Netlify security headers** in netlify.toml

## 💰 Cost Considerations

### Netlify Free Tier Limits

-   **Function invocations**: 125,000/month
-   **Function runtime**: 100 hours/month
-   **Bandwidth**: 100GB/month
-   **Build minutes**: 300/month

### Scaling

For high-traffic bots:

-   **Netlify Pro**: $19/month for higher limits
-   **MongoDB Atlas**: Consider dedicated clusters
-   **CDN**: Netlify's global CDN handles traffic automatically

## 🎉 Success!

Once deployed, your OAuth2 callback service will be:

-   🌍 **Globally accessible** via Netlify's CDN
-   🔒 **Secure** with automatic HTTPS
-   ⚡ **Fast** with edge deployment
-   📈 **Scalable** with serverless functions
-   💰 **Free** on Netlify's generous free tier

Your Discord bot users can now authenticate from anywhere in the world! 🚀

## 📞 Support

If you encounter issues:

1. Check the troubleshooting section above
2. Review Netlify function logs
3. Test each component individually
4. Verify all environment variables are set correctly

After following the configuration and migration steps above, test the full flow in a private test server before enabling it for users.
