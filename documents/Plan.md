I want to plan a poc email service in cc-email-receiver folder. The intent is to test a replacement for the cc-email-manager/src/services/email/EmailService.ts and particularly the /home/nick/development/contactcentre/cc-email-manager/src/services/StoredEmailsService.ts that relies on IMAP.
use the Microsoft outlook graph api https://learn.microsoft.com/en-us/graph/api/resources/mail-api-overview and the typescript sdk https://learn.microsoft.com/en-us/graph/tutorials/typescript-email
Stub the gmail api classes and data for later implementation, but don't do anything that would block later gmail impl
follow SOLID coding principals and only write performant and 75% test covered code.
use nestjs to define its rest api
use angular to build the front end

the cc-email-receiver service must:
-have a database service that will retrieve customer email account details, initially outlook and gmail flavours. We can run a MariaDB compatible db to support this, look at cc-email-manager/src/services/DatabaseService.ts to get a sense of the schema, each customer email account will be linked to an organization, the IMAP servers are currently defined by IEmailServer.
We can use new tables that will be seeded for the poc and contain as much of the EmailManagerSchema as we need. the db service must keep the data needed for the oidc auth flow
-Have a UX that will allow users to enter their email account details, allow them to authenticate against the outlook and then keep the necessary data and keep tokens refreshed
-Either poll or subscribe using the mail REST API to receive emails on behalf of the user
-Upon receiving an email, then follow the email process flow: parse the email headers to retrieve the message ID and other lightweight headers and keep that lightweight information in a hydration cache that keeps the lightweight heads and can use the cc-email-receiver service to hydrate to a full email (with a cache backup), then notify an external service of the new email via a simple Queue (likely end up as an aws sqs). once stored mark the email as read and move it to a configured folder
Currently the process flow in email manager sends the parsed email message to processNewEmail in cc-email-manager/src/services/EmailFlowService.ts as a ParsedMail I want to ensure that this is as light as possible and that the full email is retrevied via the cc-email-receiver when needed by the UI that allows logged in users to read the email

The target service will end up running on AWS, but on developer machines it can run as a set of docker services for the 3rd party deps and the nodejs services running under a pm2 ccpm2.config.js

