If your goal is**"users log into my app with Google and I can read their Gmail on their behalf"**, then you'll typically use:

Google Cloud Project
OAuth 2.0 Web Application Client
Gmail API
User consent with Gmail scopes (for example gmail.readonly)

This is the standard delegated-access model where each user grants your application permission to access their mailbox.

1. Create a Google Cloud Project
Go to Google Cloud Console: https://console.cloud.google.com
Create a new project.
Give it a meaningful name such as:
MyApp-EmailIntegration


Google requires all OAuth apps to belong to a Cloud project.

2. Enable the Gmail API

Navigate to:

APIs & Services
→ Library


Enable:

Gmail API


You cannot request Gmail permissions until the Gmail API is enabled.

3. Configure the OAuth Consent Screen

Navigate to:

Google Auth Platform
→ Branding


or

APIs & Services
→ OAuth Consent Screen


Fill in:

App Information
App Name
Support Email
Developer Contact Email

Audience

Choose:

External

Use this when any Google user can sign in.

Audience: External

Internal

Use only if everyone belongs to the same Google Workspace organisation.

4. Add Gmail Scopes

Navigate to:

Google Auth Platform
→ Data Access


Add the minimum scopes you need.

Examples:

Read Email
https://www.googleapis.com/auth/gmail.readonly

Read + Modify Email
https://www.googleapis.com/auth/gmail.modify

Full Mailbox Access
https://mail.google.com/


Only request the narrowest permission required because Gmail scopes are considered sensitive and may trigger Google's verification process.

5. Create OAuth Client Credentials

Navigate to:

Google Auth Platform
→ Clients


or

APIs & Services
→ Credentials
→ Create Credentials
→ OAuth Client ID


Choose:

Application Type: Web Application


This is correct for a web app with a backend API.

Example:

Name:
MyApp Production

6. Configure Redirect URIs

Add your application's callback endpoint.

Development:

http://localhost:5000/auth/google/callback


Production:

https://app.example.com/auth/google/callback


Google will only redirect to registered URIs.

7. Save the Generated Credentials

Google will provide:

Client ID
Client Secret


Store these securely.

Example:

{
  "clientId": "xxxxxxxx.apps.googleusercontent.com",
  "clientSecret": "GOCSPX-xxxxxxxx"
}


The Client Secret should never be exposed in frontend code.

8. Implement OAuth Authorization

Redirect users to Google's authorization endpoint requesting:

openid
email
profile
https://www.googleapis.com/auth/gmail.readonly


Recommended parameters:

access_type=offline
prompt=consent


This ensures you receive a refresh token so your backend can continue accessing Gmail after the user has left your application.

Example scope list:

openid
email
profile
https://www.googleapis.com/auth/gmail.readonly

9. Exchange Authorization Code

After login Google returns:

code=xxxxxx


Your backend exchanges that code for:

{
  "access_token": "...",
  "refresh_token": "...",
  "expires_in": 3600
}


Store:

Google User ID
Email Address
Refresh Token

The refresh token is what allows long-term access.

10. Reading Email

Use the Gmail API:

GET
https://gmail.googleapis.com/gmail/v1/users/me/messages


with:

Authorization: Bearer ACCESS_TOKEN


Google interprets:

users/me


as the currently authenticated user.

Receiving New Email (Important)

If by "receive email" you mean be notified when new messages arrive, don't poll continuously.

Instead configure Gmail Push Notifications:

Create a Pub/Sub topic
Grant Gmail permission to publish
Call:
POST /gmail/v1/users/me/watch

Google pushes mailbox change notifications to Pub/Sub
Your backend receives those notifications and fetches the messages

This is the recommended production architecture for Gmail integrations.

Verification Considerations

Because Gmail access uses sensitive scopes, once you move beyond testing you'll likely need:

App domain verification
Privacy policy
OAuth verification
Possibly a security assessment for highly privileged scopes

Without verification users may see the "unverified app" warning.

Recommended Scope

For most SaaS products that simply need to ingest mail:

https://www.googleapis.com/auth/gmail.readonly


Avoid requesting full mailbox access unless absolutely necessary.

If you're building this in .NET (ASP.NET Core), I can also give you a complete registration example using Google.Apis.Gmail.v1 and show how to store refresh tokens and set up Gmail push notifications.