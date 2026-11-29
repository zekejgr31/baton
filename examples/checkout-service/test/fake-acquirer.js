// In-memory acquirer that behaves like the real one for 3-D Secure:
// EU cards need Strong Customer Authentication. A charge on an EU card is only approved when it
// confirms the charge the customer authenticated (confirmCharge with the authenticationId).
// Any new charge on an EU card without SCA comes back as requires_action, and charging again
// after the redirect without the authentication is declined by the bank (card_declined).

let seq = 0;

export function createFakeAcquirer() {
  const charges = new Map();
  const byKey = new Map();
  const log = [];

  async function createCharge({ amount, currency, card, idempotencyKey, returnUrl }) {
    if (idempotencyKey && byKey.has(idempotencyKey)) return charges.get(byKey.get(idempotencyKey));
    const id = `ch_${++seq}`;
    const isEu = card.country !== 'US';
    let charge;
    if (!isEu) charge = { id, status: 'succeeded', amount, currency };
    else if (returnUrl) {
      charge = { id, status: 'requires_action', amount, currency, redirectUrl: `https://bank.example/3ds/${id}`, authenticationId: `auth_${id}` };
    } else charge = { id, status: 'failed', declineCode: 'card_declined', amount, currency };
    charges.set(id, charge);
    if (idempotencyKey) byKey.set(idempotencyKey, id);
    log.push({ op: 'create', id, status: charge.status });
    return charge;
  }

  async function confirmCharge({ chargeId, authenticationId }) {
    const charge = charges.get(chargeId);
    if (!charge) throw new Error(`No such charge: ${chargeId}`);
    if (charge.status === 'requires_action' && authenticationId === charge.authenticationId) {
      charge.status = 'succeeded';
    } else if (charge.status === 'requires_action') {
      charge.status = 'failed';
      charge.declineCode = 'authentication_failed';
    }
    log.push({ op: 'confirm', id: chargeId, status: charge.status });
    return charge;
  }

  // The customer approves the payment at their bank: the bank hands back the authentication id.
  const approve3ds = (redirectUrl) => `auth_${redirectUrl.split('/').pop()}`;

  return { createCharge, confirmCharge, approve3ds, log, charges };
}

export function createOrders(seed) {
  const rows = new Map(Object.entries(seed));
  return {
    async get(id) {
      return rows.get(id);
    },
    async update(id, patch) {
      rows.set(id, { ...rows.get(id), ...patch });
    },
    rows,
  };
}
