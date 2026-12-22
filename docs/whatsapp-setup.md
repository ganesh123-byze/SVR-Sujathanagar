# WhatsApp order updates: setup

The store sends the customer a WhatsApp message when an order is placed and when it is confirmed,
packed, shipped, delivered, cancelled or refunded. It uses Meta's WhatsApp Cloud API. WhatsApp only
allows a business to start a conversation with **pre-approved message templates**, so the texts below
must be approved in Meta before any message will be delivered.

Each order's page in the admin panel has a **Customer messages** card showing every attempt: *Sent*,
*Failed* (with Meta's reason) or *Not sent* (WhatsApp is not configured).

## 1. Create the WhatsApp Business account (one time)
1. Go to <https://developers.facebook.com>, create an app of type **Business**, and add the **WhatsApp** product.
2. In **WhatsApp → API Setup** you get a **Phone number ID**. Add and verify the store's real number
   (it cannot already be registered on the normal WhatsApp or WhatsApp Business app).
3. Complete **Business verification** in Meta Business Settings. Without it the daily limit is very low.
4. Create a **permanent access token**: Business Settings → Users → **System users** → add a system user →
   assign the WhatsApp app → *Generate token* with the `whatsapp_business_messaging` and
   `whatsapp_business_management` permissions. (The 24-hour token shown on the API Setup page is for testing only.)

## 2. Submit these five templates
In **WhatsApp Manager → Message templates → Create template**. Category **Utility**, language **English**
(code `en`). Use the **exact names** below, or set the matching `SVR_WHATSAPP_TPL_*` variable.
Meta asks for an example for each `{{n}}`; any sample value works.

| Name | Body |
|---|---|
| `svr_order_placed` | `Hi {{1}}, thank you for shopping with SVR Collections! Your order {{2}} for {{3}} is placed. Track it here: {{4}}` |
| `svr_order_update` | `Hi {{1}}, your SVR Collections order {{2}} is now {{3}}. Details: {{4}}` |
| `svr_order_shipped` | `Hi {{1}}, your order {{2}} has shipped with {{3}}. Tracking number: {{4}}. Track it here: {{5}}` |
| `svr_refund_issued` | `Hi {{1}}, a refund of {{3}} for your order {{2}} has been issued. It usually reaches your account in 5-7 working days.` |
| `svr_payment_failed` | `Hi {{1}}, we could not confirm the payment for order {{2}}, so it was not placed. If any amount was debited, your bank will refund it automatically.` |

Approval usually takes minutes to a day.

## 3. Turn it on (Render → svr-api → Environment)
| Key | Value |
|---|---|
| `SVR_WHATSAPP_ENABLED` | `true` |
| `SVR_WHATSAPP_TOKEN` | the permanent access token |
| `SVR_WHATSAPP_PHONE_NUMBER_ID` | the Phone number ID |

Save and redeploy. The server refuses to start with `SVR_WHATSAPP_ENABLED=true` and a missing token or ID.

## Testing
- Before the number is verified, Meta's **test number** can only message phone numbers you have added as
  recipients in API Setup (each must accept a code). Place an order using one of those numbers.
- Move the order through *Confirmed → Packed → Shipped* in the admin panel and watch the
  **Customer messages** card.

## Common failures (shown in the card)
| Message | Meaning |
|---|---|
| `Template does not exist` / code 132001 | Name or language does not match an approved template |
| `Number of parameters does not match` / 132000 | The template body has a different number of `{{n}}` than listed above |
| `Recipient phone number not in allowed list` / 131030 | Test number: add the customer's number as a recipient |
| `Error validating access token` / 190 | Token expired or wrong. Use a permanent system-user token |
| `Not sent: WhatsApp is not configured` | `SVR_WHATSAPP_ENABLED` is not `true` on the server |

## Costs and consent
Meta charges per conversation (roughly ₹0.3-0.9 for utility messages in India). Customers give their
number at checkout to get order updates, which is the opt-in for these transactional messages.
Do not use these templates for marketing.
