/*
 * Policy text supplied by SVR Collections (copied from their existing site, svrcollections.com,
 * on 21 Dec 2026). Body text uses the RichText format: blank line = new paragraph,
 * lines starting with "- " = bullet list.
 *
 * Edits made while copying (confirm with the client):
 *  - Cancellation policy §2: the live site still had "[YOUR MOBILE NUMBER]" / "[YOUR EMAIL ADDRESS]"
 *    placeholders; filled with the store's published WhatsApp number and email.
 *  - Shipping policy §8: the live page stops mid-sentence after "strikes,"; the sentence was
 *    completed with "or other circumstances beyond our reasonable control."
 *  - Privacy policy §13: removed the square brackets around the email address.
 */

export interface PolicySection { heading: string; body: string }
export interface Policy { title: string; updated: string; intro?: string; sections: PolicySection[]; outro?: string }

const CONTACT_BLOCK = `SVR Collections
Near Crown Bakery, Beside Gastro Hospital,
Sujatha Nagar, Visakhapatnam – 530051

Phone: 8885711638

Business Hours: 10:00 AM – 8:00 PM`

export const POLICIES: Record<string, Policy> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective date: 20 September 2026',
    intro: `SVR Collections respects your privacy and is committed to protecting the personal information you provide while using our website, products and services.

By accessing or using the SVR Collections website, you agree to the practices described in this Privacy Policy.`,
    sections: [
      { heading: 'Information We Collect', body: `When you visit our website, contact us, place an order or request a service, we may collect information such as:

- Name
- Mobile number
- Email address
- Delivery / billing address
- Product and order details
- Payment-related information
- Information provided through contact forms
- Messages or enquiries sent through WhatsApp or other communication channels

We collect only the information reasonably required to provide our products and services.` },
      { heading: 'How We Use Your Information', body: `Your information may be used for:

- Processing and delivering your orders
- Contacting you regarding your order
- Responding to enquiries and customer support requests
- Processing returns, refunds or exchanges
- Providing information about our products and offers, where permitted
- Improving our website, products and customer experience
- Preventing fraud, misuse or unauthorized activities
- Complying with applicable legal requirements` },
      { heading: 'Payment Information', body: `Payments may be processed through third-party payment providers.

SVR Collections does not intend to store your complete debit card, credit card, UPI PIN, CVV or banking passwords on its own servers.

Payment information may be handled directly by the applicable payment gateway according to its own privacy and security practices.` },
      { heading: 'Cookies', body: `Our website may use cookies and similar technologies to:

- Keep the website functioning properly
- Understand website usage
- Improve website performance
- Remember certain preferences
- Support analytics and marketing activities where applicable

You may control or disable cookies through your browser settings. Some website functions may not work properly if certain cookies are disabled.` },
      { heading: 'Sharing of Information', body: `We do not sell or rent your personal information to third parties.

We may share necessary information with trusted service providers when required to provide our services, such as:

- Delivery and courier partners
- Payment gateway providers
- Website hosting and technology providers
- Customer support or communication service providers
- Government authorities or law-enforcement agencies when legally required

Such sharing will be limited to what is reasonably necessary for the relevant purpose.` },
      { heading: 'Data Security', body: `We take reasonable measures to protect your personal information from unauthorized access, misuse, alteration or disclosure.

However, no internet transmission or electronic storage system can be guaranteed to be completely secure.` },
      { heading: 'Third-Party Links', body: `Our website may contain links to third-party websites, payment services, social media platforms or other services.

SVR Collections is not responsible for the privacy practices or content of third-party websites. We recommend reviewing their respective privacy policies before providing personal information.` },
      { heading: 'Children’s Privacy', body: `Our website is not intentionally designed to collect personal information from children without appropriate parental or guardian involvement.

If you believe that a child has provided personal information to us improperly, please contact us so that we can take appropriate action.` },
      { heading: 'Your Choices', body: `You may contact us regarding:

- Access to personal information we hold about you
- Correction of inaccurate information
- Questions about how your information is used
- Withdrawal of certain communications or marketing preferences
- Requests concerning your personal information, subject to applicable law` },
      { heading: 'Marketing Communications', body: `If you provide your contact details and consent to receive promotional communications, we may contact you regarding products, offers and services.

You may request to stop promotional communications at any time.` },
      { heading: 'Data Retention', body: `We retain personal information only for as long as reasonably necessary for the purposes described in this Privacy Policy, including order processing, customer support, accounting, legal and regulatory requirements.` },
      { heading: 'Changes to This Privacy Policy', body: `SVR Collections may update this Privacy Policy from time to time.

Any updated version will be published on this page with the revised effective date.

We encourage customers to review this page periodically.` },
      { heading: 'Contact Us', body: `If you have any questions, concerns or requests regarding this Privacy Policy, please contact us.

SVR Collections
Address: Sujatha Nagar, Visakhapatnam – 530051
Phone: 8885711638
Email: svrcollections888@gmail.com` },
    ],
    outro: 'By using the SVR Collections website, you acknowledge that you have read and understood this Privacy Policy.',
  },

  terms: {
    title: 'Terms & Conditions',
    updated: 'Last updated: 25 September 2026',
    intro: 'Welcome to SVR Collections. By accessing or using our website, placing an order, or purchasing any product through our website, you agree to the following Terms & Conditions.',
    sections: [
      { heading: 'About SVR Collections', body: `SVR Collections is a retail store offering products including Sarees, Women’s Wear, Nighties, Fancy Items, Bangles, Gifts, CZ Jewellery, Inner Wear and other fashion and lifestyle products.

Store Address:
Near Crown Bakery, Beside Gastro Hospital, Sujatha Nagar, Visakhapatnam – 530051

Contact: 8885711638 / 8885711654` },
      { heading: 'Product Information', body: `We make reasonable efforts to display product images, colours, descriptions, prices and other information accurately.

However:

- Actual product colours may vary slightly depending on your device screen and lighting.
- Minor variations in design, finishing, texture or appearance may occur.
- Product images are for representation and reference.
- Product specifications will be based on the information provided on the product page.` },
      { heading: 'Prices', body: `All product prices displayed on the website are subject to change without prior notice.

Applicable delivery charges, taxes or other charges, if any, will be displayed or communicated before order confirmation.` },
      { heading: 'Orders', body: `An order placed through our website, WhatsApp, phone or other available channels is subject to confirmation and product availability.

SVR Collections reserves the right to cancel or modify an order in cases including:

- Product being unavailable
- Incorrect product information or pricing
- Incorrect customer details
- Payment-related issues
- Suspected fraudulent transactions
- Unavoidable operational or delivery issues

If an order is cancelled by SVR Collections after payment has been received, the eligible amount will be refunded through the applicable payment method.` },
      { heading: 'Payment', body: `Customers may use the payment methods made available by SVR Collections.

Orders may be processed only after successful payment confirmation, where advance payment is required.` },
      { heading: 'Delivery', body: `Delivery timelines depend on product availability, destination, courier service and other circumstances.

Customers are responsible for providing a correct and complete delivery address and contact number.

SVR Collections shall not be responsible for delays caused by incorrect address details, customer unavailability, courier delays, natural events or other circumstances beyond our reasonable control.

Please refer to our Shipping Policy for additional information.` },
      { heading: 'Cancellation', body: `Order cancellation requests should be made as soon as possible after placing the order.

Once an order has been packed, dispatched or handed over to the courier, cancellation may not be possible.` },
      { heading: 'Returns and Refunds', body: `Returns and refunds are subject to our Refund & Return Policy.

Customers should carefully check the applicable return conditions before placing an order.` },
      { heading: 'Website Content', body: `All website content, including photographs, product descriptions, logos, text, graphics and other materials, belongs to or is used by SVR Collections and should not be copied, reproduced or commercially used without permission.` },
      { heading: 'Customer Responsibility', body: `Customers agree to provide accurate information while placing an order, including:

- Full Name
- Mobile Number
- Delivery Address
- PIN Code
- Email Address, where required

Customers are responsible for ensuring that the information provided is accurate.` },
      { heading: 'Promotions and Offers', body: `Discounts, promotional offers, cashback, giveaways and other promotional campaigns may have separate terms and conditions.

SVR Collections reserves the right to modify, suspend or discontinue promotional offers where permitted by applicable law.` },
      { heading: 'Limitation', body: `SVR Collections will take reasonable care to provide accurate information and fulfil confirmed orders.

However, we cannot be responsible for circumstances beyond our reasonable control, including courier disruptions, natural disasters, technical failures, strikes or other force majeure events.

Nothing in these Terms & Conditions is intended to limit any consumer rights available under applicable law.` },
      { heading: 'Changes to Terms', body: `SVR Collections may update these Terms & Conditions from time to time.

The updated version will be published on this website with the revised date.` },
      { heading: 'Contact Us', body: `For questions regarding orders, products, returns or these Terms & Conditions, please contact us:

${CONTACT_BLOCK}` },
    ],
  },

  shipping: {
    title: 'Shipping Policy',
    updated: 'Effective date: 05 October 2026',
    intro: 'At SVR Collections, we aim to deliver your orders safely and on time. This Shipping Policy explains our order processing, dispatch and delivery procedures.',
    sections: [
      { heading: 'Order Processing', body: `- Orders are generally processed within 1–3 business days after order confirmation.
- Orders placed on Sundays and public holidays may be processed on the next working day.
- Customized or personalized products may require additional processing time.
- Once your order is dispatched, tracking details will be shared where available.` },
      { heading: 'Estimated Delivery Time', body: `Typical delivery estimates after dispatch are:

- Local / Nearby Areas: 1–3 business days
- Telangana & Andhra Pradesh: 2–5 business days
- Other parts of India: 3–7 business days
- Remote locations: 5–10 business days

These are estimated timelines and are not guaranteed delivery dates.` },
      { heading: 'Shipping Charges', body: `Shipping charges may depend on the destination, order value, product weight, size and courier service.

Any applicable shipping charge will be communicated or displayed before order confirmation.

SVR Collections may offer free shipping during selected promotional campaigns or on qualifying orders.` },
      { heading: 'Courier Services', body: `Orders may be delivered through suitable courier/logistics partners depending on destination and service availability.

The courier partner may vary from order to order.` },
      { heading: 'Tracking', body: `Where tracking is available, customers will receive a tracking number or tracking link through WhatsApp, SMS, email or another available communication channel.

Tracking updates may take some time to appear after dispatch.` },
      { heading: 'Delivery Address', body: `Customers must provide a complete and accurate delivery address, including:

- Full Name
- House/Flat Number
- Street/Area
- City/Town/Village
- District
- State
- PIN Code
- Active Mobile Number

SVR Collections is not responsible for delivery problems caused by incorrect or incomplete information supplied by the customer.` },
      { heading: 'Failed Delivery', body: `If delivery fails because of an incorrect address, customer unavailability, refusal to accept the parcel, failure to respond to the courier, or repeated unsuccessful delivery attempts, the parcel may be returned to SVR Collections.

Additional shipping charges may apply if the customer requests re-shipment.` },
      { heading: 'Delivery Delays', body: `Delivery may be delayed because of weather conditions, festivals, courier workload, transportation problems, strikes or other circumstances beyond our reasonable control.` },
    ],
  },

  returns: {
    title: 'Refund & Return Policy',
    updated: 'Last updated: 25 September 2026',
    intro: 'At SVR Collections, we want our customers to have a satisfactory shopping experience. Please read the following Return and Refund Policy before placing an order.',
    sections: [
      { heading: 'Return Eligibility', body: `A return may be accepted where the product received is:

- Damaged
- Defective
- Incorrectly supplied
- Missing from the order
- Significantly different from the product ordered

All return requests are subject to verification.` },
      { heading: 'Return Request Period', body: `Customers should contact SVR Collections as soon as possible after receiving the order if there is any issue with the product.

Please provide:

- Order number
- Customer name
- Mobile number
- Photographs of the product
- Photographs/videos of the package, where relevant
- Description of the issue

Return requests submitted after the applicable return period may not be accepted.` },
      { heading: 'Product Condition', body: `For an eligible return, the product should generally be:

- Unused
- Unwashed
- Unworn
- Undamaged
- In original condition
- With original packaging, tags and accessories, where applicable

Products that have been used, washed, altered, damaged by the customer or returned without required accessories/tags may not be eligible for return.` },
      { heading: 'Non-Returnable Products', body: `Certain products may not be eligible for return due to hygiene, customisation or product-specific reasons.

This may include:

- Inner Wear
- Personal-use/hygiene-sensitive products
- Customised products
- Products prepared specifically according to customer requirements
- Products clearly marked as non-returnable on the product/order page

The applicable return conditions will be communicated before or at the time of purchase wherever required.` },
      { heading: 'Sarees, Jewellery and Fashion Products', body: `For Sarees, CZ Jewellery, Bangles, Women’s Wear, Nighties and other fashion products, customers should carefully check the product details before ordering.

Minor differences in colour caused by photography, lighting or individual screen settings may not necessarily constitute a product defect.` },
      { heading: 'Wrong or Damaged Product', body: `If you receive a wrong or damaged product, please contact us with clear photographs/videos.

After verification, SVR Collections may provide an appropriate resolution, which may include:

- Replacement
- Return and refund
- Other suitable resolution

The resolution will depend on the nature of the issue and product availability.` },
      { heading: 'Refund Process', body: `If a refund is approved, the eligible refund amount will be processed through the applicable payment method or another suitable method communicated by SVR Collections.

Refund processing time may depend on the payment gateway, bank or financial institution.` },
      { heading: 'Shipping Charges', body: `Where a return is accepted because the product was damaged, defective, incorrect or otherwise eligible under the applicable policy, return-shipping arrangements will be communicated by SVR Collections.

For customer-requested returns or other situations where a return is permitted, applicable shipping/return costs may be deducted or borne by the customer, subject to the applicable terms.` },
      { heading: 'Order Cancellation', body: `Customers should contact SVR Collections immediately if they wish to cancel an order.

Cancellation may not be possible once the order has been packed or dispatched.

If a cancellation is accepted after payment, the eligible amount will be refunded according to the applicable cancellation terms.` },
      { heading: 'Exchange', body: `Exchange may be offered for eligible products depending on product availability and the applicable product-specific conditions.

An exchange is not guaranteed if the requested replacement product is unavailable.` },
      { heading: 'Refund Not Applicable for Customer Preference', body: `A return or refund may not be available merely because of a change of mind, colour preference, size preference or personal preference, except where applicable law or the product-specific policy provides otherwise.` },
      { heading: 'Verification', body: `SVR Collections may request photographs, videos, unboxing evidence or other information to verify a damage, defect, wrong-product or missing-item claim.

Providing false or misleading information may result in rejection of the claim.` },
      { heading: 'Consumer Rights', body: `Nothing in this policy is intended to take away any rights or remedies available to consumers under applicable Indian law.

SVR Collections will handle eligible complaints and refund requests in accordance with applicable laws and regulations.` },
      { heading: 'Contact Us', body: `For returns, refunds or complaints, please contact:

${CONTACT_BLOCK}` },
    ],
  },

  cancellation: {
    title: 'Cancellation Policy',
    updated: 'Effective date: 05 October 2026',
    sections: [
      { heading: 'Order Cancellation', body: `Customers may request cancellation of an order before the order has been dispatched, subject to our ability to process the request.

Once an order has been dispatched, cancellation may not be possible.` },
      { heading: 'How to Cancel', body: `To request cancellation, contact SVR Collections as soon as possible.

Please provide:

- Order Number
- Customer Name
- Registered Mobile Number
- Reason for Cancellation

WhatsApp: 8885711638
Email: svrcollections888@gmail.com` },
      { heading: 'Cancellation After Dispatch', body: `Orders that have already been dispatched generally cannot be cancelled through the normal cancellation process.

If the customer refuses delivery, additional shipping or return-to-origin charges may apply where applicable.` },
      { heading: 'Customized Products', body: `Customized, personalized or made-to-order products may not be cancellable once processing has started.` },
      { heading: 'Refund for Cancelled Orders', body: `If an eligible prepaid order is successfully cancelled, the applicable refund will be initiated after cancellation confirmation.

The actual time for the amount to appear in the customer’s account may depend on the payment gateway, bank or payment provider.` },
      { heading: 'Cancellation by SVR Collections', body: `SVR Collections may cancel an order in exceptional circumstances, including:

- Product unavailable
- Pricing or listing error
- Delivery location not serviceable
- Suspected fraudulent transaction
- Incorrect or incomplete order information
- Unforeseen operational circumstances

Where applicable, the customer will be informed and an appropriate refund will be processed.` },
    ],
  },
}

/** About-us content from svrcollections.com/about-us. */
export const ABOUT = {
  intro: [
    'SVR Collections is your trusted destination for fashionable women’s wear, sarees, jewellery, bangles, gifts and more.',
    'Located in Sujatha Nagar, Pendurthi, Visakhapatnam, we bring together stylish collections and affordable prices for everyday shopping, festivals, functions and special occasions.',
  ],
  offer: [
    { title: "Women's Wear", text: 'Sarees, Kurties, Dresses & more' },
    { title: 'CZ Jewellery', text: 'Necklaces, Earrings & more' },
    { title: 'Gifts & Fancy', text: 'Bangles, Fancy Items & Gifts' },
    { title: 'Nighties', text: 'Nighties, Saree Petticoats, Inner wear etc.' },
    { title: 'Sarees', text: 'Fancy and Cotton Sarees etc.' },
    { title: 'Fashion Accessories', text: 'All Fancy and Ear rings & Clips and Bindis etc.' },
  ],
  mission: [
    'Our mission is to make quality fashion accessible at reasonable prices while providing customers with variety, convenience and friendly service.',
    'Whether you are shopping for everyday wear, festivals, functions or special occasions, we aim to make your shopping experience simple and enjoyable.',
  ],
  motto: 'Best Price • Best Quality • Latest Fashion',
  why: [
    { title: 'Best Price', text: 'Quality products at affordable prices.' },
    { title: 'Latest Fashion', text: 'New designs and trending collections regularly.' },
    { title: 'Wide Variety', text: 'Sarees, women’s wear, jewellery, bangles, gifts and more.' },
    { title: 'Customer First', text: 'Friendly service and customer-focused shopping experience.' },
  ],
  services: ['Saree Pleating', 'Gift Packing', 'Photo Frames', 'Camphor Garlands', 'Pooja Kits', 'Posters', 'ID Cards',
    'Passport Size Photos', 'RTO Services', 'Online Services', 'Insurance Services'],
  serviceHighlights: [
    { title: 'Saree Pleating', text: 'Saree pleating starting at just ₹299.' },
    { title: 'Gift Packing', text: 'All gifts packed in premium style.' },
    { title: 'Camphor Garlands', text: 'We can customise camphor garlands for weddings.' },
  ],
  online: 'Can’t visit our store? You can also contact us for product enquiries and online orders. Online orders and courier service available; delivery subject to applicable conditions.',
}
