import { MONEY } from '../config/balance.js';

// The player's money: earned from kills, spent on weapon chests.
export class Economy {
  constructor() {
    this.money = 0;
  }

  reset() {
    this.money = 0;
  }

  // part: 'head' | 'body' | 'limb' | 'other'. Returns the amount earned.
  awardKill(part) {
    const amount = MONEY[part] ?? MONEY.other;
    this.money += amount;
    return amount;
  }

  canAfford(price) {
    return this.money >= price;
  }

  spend(price) {
    if (this.money < price) return false;
    this.money -= price;
    return true;
  }
}
