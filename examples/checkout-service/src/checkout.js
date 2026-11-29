// Card checkout: charge the card, sending the customer through 3-D Secure when the bank asks for it.
//
// Flow:
//   1. startCheckout() charges the card. US cards usually succeed right away. EU cards need Strong
//      Customer Authentication (SCA), so the acquirer answers "requires_action" with a 3DS URL.
//   2. The customer approves the payment at their bank and comes back to /checkout/return.
//   3. completeCheckout() finishes the payment.

export function createCheckout({ acquirer, orders }) {
  async function startCheckout({ orderId, card, returnUrl }) {
    const order = await orders.get(orderId);
    const charge = await acquirer.createCharge({
      amount: order.total,
      currency: order.currency,
      card,
      idempotencyKey: `order-${orderId}`,
      returnUrl,
    });

    if (charge.status === 'requires_action') {
      await orders.update(orderId, { status: 'awaiting_3ds', chargeId: charge.id });
      return { next: 'redirect', url: charge.redirectUrl };
    }
    if (charge.status === 'succeeded') {
      await orders.update(orderId, { status: 'paid', chargeId: charge.id });
      return { next: 'done' };
    }
    await orders.update(orderId, { status: 'failed', declineCode: charge.declineCode });
    return { next: 'failed', declineCode: charge.declineCode };
  }

  // Called when the customer comes back from their bank's 3-D Secure page.
  async function completeCheckout({ orderId, card, authenticationId }) {
    const order = await orders.get(orderId);
    const charge = await acquirer.createCharge({
      amount: order.total,
      currency: order.currency,
      card,
      idempotencyKey: `order-${orderId}-return`,
    });

    if (charge.status === 'succeeded') {
      await orders.update(orderId, { status: 'paid', chargeId: charge.id });
      return { next: 'done' };
    }
    await orders.update(orderId, { status: 'failed', declineCode: charge.declineCode });
    return { next: 'failed', declineCode: charge.declineCode };
  }

  return { startCheckout, completeCheckout };
}
