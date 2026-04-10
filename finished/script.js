'use strict';
/*
 * ============================================================
 *  RPG Battle Engine — Software Specification Demo
 * ============================================================
 *
 *  Class hierarchy (mirrors the lesson plan spec):
 *
 *    Combatant  (abstract base — like Module in Cryptii)
 *      ├── Character  (player-controlled — like Codec)
 *      │     ├── Mage
 *      │     └── Warrior   (isAutoControlled ally)
 *      └── Enemy  (AI-controlled — like View)
 *            ├── Dragon
 *            └── Orc
 *
 *    BattleManager  (central controller — like Pipeline)
 *    UIManager      (rendering layer)
 *
 * ============================================================
 */


/* ============================================================
   COMBATANT — Abstract Base Class
   Equivalent to "Module" in the spec. Defines the interface
   that BattleManager.executeTurn() depends on.
   ============================================================ */
class Combatant {
  constructor(id, name, baseStats) {
    // Prevent direct instantiation of the abstract class
    if (new.target === Combatant) {
      throw new TypeError('Combatant is abstract and cannot be instantiated directly.');
    }

    this.id        = id;    // Unique string identifier — never shared with another combatant
    this.name      = name;
    this.classLabel = '';
    this.emoji      = '⚔';

    // stats: Base template object describing all configurable values.
    // Structured as named rows, each containing one or more stat keys.
    // Mirrors the spec's options object pattern exactly.
    this.stats = baseStats;

    // current_stats: Runtime state copy of stats — modified during battle.
    // Equivalent to spec's current_options — stores *selected* values.
    this.current_stats = JSON.parse(JSON.stringify(baseStats));

    this.isPlayer = false;  // true = player-controlled; awaits UI input
    this.isAlly   = false;  // true = friendly AI; false = enemy
  }

  // ── Abstract method — every subclass MUST override ──────
  // Receives the current gameState, performs one action, returns updated gameState.
  // This is the single interface BattleManager depends on (like process(input)).
  takeTurn(gameState) {
    throw new Error(`${this.constructor.name} must implement takeTurn(gameState)`);
  }

  // Returns current_stats for UIManager to render the panel.
  // UIManager calls this without knowing which subclass it is.
  getStats() {
    return this.current_stats;
  }

  // Checks whether this combatant can legally act this turn.
  // Called by BattleManager before takeTurn() — fails early with a message.
  validate(gameState) {
    if (!this.isAlive())               return false;
    if (this.current_stats.stunned)    return false;
    return true;
  }

  // Apply incoming damage, reduced by defense. Clears guard flag after use.
  takeDamage(rawAmount) {
    const def = this.current_stats._guarding
      ? this.current_stats.defense * 2
      : this.current_stats.defense;
    this.current_stats._guarding = false;
    const dmg = Math.max(1, Math.floor(rawAmount - def * 0.6));
    this.current_stats.hp = Math.max(0, this.current_stats.hp - dmg);
    return dmg;
  }

  isAlive() {
    return this.current_stats.hp > 0;
  }

  // render() — returns a structured data object UIManager uses to build the DOM.
  // Loops through the stats object rows, just as the spec's render() loops
  // through the options object to build dropdowns.
  render() {
    return {
      id:           this.id,
      name:         this.name,
      classLabel:   this.classLabel,
      emoji:        this.emoji,
      current_stats: this.current_stats,
      isAlive:      this.isAlive(),
      isPlayer:     this.isPlayer,
      isAlly:       this.isAlly
    };
  }
}


/* ============================================================
   CHARACTER — extends Combatant
   Handles player-controlled combatants. Equivalent to "Codec"
   in the spec — the character's ability direction (attack/heal)
   is determined by the current_options-style pendingAction.
   ============================================================ */
class Character extends Combatant {
  constructor(id, name, baseStats) {
    super(id, name, baseStats);
    this.isPlayer = true;

    // Set by UIManager right before calling takeTurn().
    // Equivalent to selecting a direction (encode/decode) in Codec.
    this.pendingAction = null;

    // options: Describes available abilities using the spec's row structure.
    // Each row contains a category name mapped to an array of valid values.
    // UIManager iterates this object to build ability buttons — just as the
    // spec's render() iterates options to build dropdowns.
    this.options = {};
  }

  // Abstract — each Character subclass implements its own ability logic,
  // just as Codec subclasses implement encode() / decode().
  useAbility(abilityName, target, gameState) {
    throw new Error(`${this.constructor.name} must implement useAbility()`);
  }

  // Reverses or cancels the last effect (buff removal, reaction abilities).
  // Equivalent to decode() reversing what encode() did.
  recover(abilityName, target) {
    return null; // Base no-op; subclasses override as needed
  }

  // Reads pendingAction (set by UIManager), then delegates to useAbility().
  // Exactly parallels Codec.process() → encode() / decode() delegation.
  takeTurn(gameState) {
    if (!this.pendingAction) {
      return { ...gameState, lastLog: `${this.name} hesitates — no action selected.` };
    }
    const { ability, target } = this.pendingAction;
    this.pendingAction = null;
    return this.useAbility(ability, target, gameState);
  }

  // Returns the options object; UIManager calls this to render ability buttons.
  getOptions() {
    return this.options;
  }
}


/* ============================================================
   ENEMY — extends Combatant
   AI-controlled combatants. Equivalent to "View" in the spec —
   takeTurn() selects and applies an action automatically, with
   no external configuration required.
   ============================================================ */
class Enemy extends Combatant {
  constructor(id, name, baseStats) {
    super(id, name, baseStats);
    this.isPlayer = false;
    this.isAlly   = false;
  }

  // Default AI: target the lowest-HP friendly combatant.
  // Subclasses override for more complex behaviour (fire breath, etc.)
  takeTurn(gameState) {
    const targets = gameState.combatants.filter(c => (c.isPlayer || c.isAlly) && c.isAlive());
    if (!targets.length) return gameState;

    const target = targets.reduce((weakest, c) =>
      c.current_stats.hp < weakest.current_stats.hp ? c : weakest
    );
    const dmg = target.takeDamage(this.current_stats.attack);
    return {
      ...gameState,
      lastLog:      `${this.name} strikes ${target.name} for ${dmg} damage!`,
      lastActorId:  this.id,
      lastTargetId: target.id
    };
  }
}


/* ============================================================
   MAGE — extends Character
   Player-controlled. Casts elemental spells and heals.
   The options object drives the ability button layout.
   ============================================================ */
class Mage extends Character {
  constructor(id, name) {
    const baseStats = {
      hp: 80, maxHp: 80,
      mp: 42, maxMp: 42,
      attack: 0, defense: 4,
      speed: 9
    };
    super(id, name, baseStats);
    this.classLabel = 'Mage';
    this.emoji      = '🧙';

    // options object: structured exactly as the spec describes.
    // row1 maps the "spell" category to an array of valid options.
    // UIManager iterates this to build one button per ability value.
    this.options = {
      row1: { spell: ['Fireball', 'Ice Shard', 'Thunder', 'Heal'] }
    };

    this.mpCosts    = { 'Fireball': 12, 'Ice Shard': 8, 'Thunder': 16, 'Heal': 10 };
    this.spellPower = { 'Fireball': 32, 'Ice Shard': 24, 'Thunder': 40, 'Heal': 30 };
    this.elements   = { 'Fireball': 'fire', 'Ice Shard': 'ice', 'Thunder': 'lightning' };
  }

  // encode() equivalent — applies the chosen spell effect.
  useAbility(abilityName, target, gameState) {
    const cost = this.mpCosts[abilityName] ?? 0;

    if (this.current_stats.mp < cost) {
      return {
        ...gameState,
        lastLog:     `${this.name} needs ${cost} MP for ${abilityName} but only has ${this.current_stats.mp}!`,
        lastActorId: this.id
      };
    }

    this.current_stats.mp -= cost;

    // ── Heal: self-target restoration ───────────────────────
    if (abilityName === 'Heal') {
      const prev   = this.current_stats.hp;
      this.current_stats.hp = Math.min(this.current_stats.maxHp, this.current_stats.hp + this.spellPower.Heal);
      const gained = this.current_stats.hp - prev;
      return {
        ...gameState,
        lastLog:      `✨ ${this.name} casts Heal, restoring ${gained} HP!`,
        lastActorId:  this.id,
        lastTargetId: this.id
      };
    }

    // ── Offensive spell: check target's elemental resistance ─
    // Resistance values come from target.current_stats.resistances,
    // which mirrors the spec's resistance dropdown structure.
    const elem       = this.elements[abilityName];
    const resistance = target.current_stats.resistances?.[elem] ?? 'none';

    const multipliers = { immune: 0, half: 0.5, none: 1, weak: 1.6 };
    const mult        = multipliers[resistance] ?? 1;
    const baseDmg     = Math.floor(this.spellPower[abilityName] * mult);
    const dmg         = target.takeDamage(baseDmg);

    const suffix = mult === 0   ? ' 🛡 Immune!'
                 : mult > 1     ? ' 💥 Weakness!'
                 : mult < 1     ? ' (Resisted)'
                 : '';

    return {
      ...gameState,
      lastLog:      `🔮 ${this.name} casts ${abilityName} on ${target.name} for ${dmg} dmg!${suffix}`,
      lastActorId:  this.id,
      lastTargetId: target.id
    };
  }
}


/* ============================================================
   WARRIOR — extends Character (AI-controlled ally)
   Same class hierarchy as Mage but isAutoControlled = true,
   so BattleManager auto-executes its turn without waiting for
   player input. Demonstrates that Character subclasses can be
   driven by AI just by setting pendingAction before takeTurn().
   ============================================================ */
class Warrior extends Character {
  constructor(id, name) {
    const baseStats = {
      hp: 130, maxHp: 130,
      mp: 20,  maxMp: 20,
      attack: 20, defense: 14,
      speed: 5
    };
    super(id, name, baseStats);
    this.isPlayer        = false;
    this.isAlly          = true;
    this.isAutoControlled = true; // AI drives this ally
    this.classLabel = 'Warrior';
    this.emoji      = '🗡';

    this.options = {
      row1: { action: ['Slash', 'Guard', 'Power Strike'] }
    };
    this.mpCosts = { 'Slash': 0, 'Guard': 0, 'Power Strike': 8 };
  }

  useAbility(abilityName, target, gameState) {
    this.current_stats.mp = Math.max(0, this.current_stats.mp - (this.mpCosts[abilityName] ?? 0));

    if (abilityName === 'Guard') {
      this.current_stats._guarding = true;
      return {
        ...gameState,
        lastLog:     `🛡 ${this.name} braces for impact! (Defense doubled next hit)`,
        lastActorId: this.id
      };
    }

    const mult    = abilityName === 'Power Strike' ? 2.2 : 1;
    const rawDmg  = Math.floor(this.current_stats.attack * mult);
    const dmg     = target.takeDamage(rawDmg);
    const icon    = abilityName === 'Power Strike' ? '⚡' : '🗡';
    return {
      ...gameState,
      lastLog:      `${icon} ${this.name} uses ${abilityName} on ${target.name} for ${dmg} dmg!`,
      lastActorId:  this.id,
      lastTargetId: target.id
    };
  }

  // AI decision-making: overrides takeTurn() to pick ability + target,
  // then calls super.takeTurn() which delegates to useAbility() as normal.
  takeTurn(gameState) {
    const foes = gameState.combatants.filter(c => !c.isPlayer && !c.isAlly && c.isAlive());
    if (!foes.length) return gameState;

    const rand = Math.random();
    let ability, target;

    if (this.current_stats.hp < this.current_stats.maxHp * 0.35) {
      // Low HP — guard
      ability = 'Guard';
      target  = this;
    } else if (rand < 0.28 && this.current_stats.mp >= 8) {
      // Power Strike
      ability = 'Power Strike';
      target  = foes[Math.floor(Math.random() * foes.length)];
    } else {
      // Standard Slash — target weakest enemy
      ability = 'Slash';
      target  = foes.reduce((a, b) => a.current_stats.hp < b.current_stats.hp ? a : b);
    }

    this.pendingAction = { ability, target };
    return super.takeTurn(gameState); // Character.takeTurn → useAbility()
  }
}


/* ============================================================
   DRAGON — extends Enemy
   Overrides takeTurn() for a multi-target fire breath attack.
   Resistances object in current_stats uses the spec's row
   structure: each element maps to one of ['immune','half','weak','none'].
   ============================================================ */
class Dragon extends Enemy {
  constructor(id, name) {
    const baseStats = {
      hp: 200, maxHp: 200,
      mp: 0,   maxMp: 0,
      attack: 28, defense: 10,
      speed: 7,
      // Resistance row — mirrors spec's "dropdowns" for each element
      resistances: { fire: 'immune', ice: 'weak', lightning: 'half' }
    };
    super(id, name, baseStats);
    this.classLabel = 'Dragon';
    this.emoji      = '🐉';
  }

  takeTurn(gameState) {
    const party = gameState.combatants.filter(c => (c.isPlayer || c.isAlly) && c.isAlive());
    if (!party.length) return gameState;

    // 30% chance: fire breath hits the whole party
    if (Math.random() < 0.3) {
      let log = `🔥 ${this.name} breathes FIRE across the whole party!`;
      let lastId = null;
      party.forEach(t => {
        const dmg = t.takeDamage(20);
        log      += `  ${t.name} −${dmg}`;
        lastId    = t.id;
      });
      return { ...gameState, lastLog: log, lastActorId: this.id, lastTargetId: lastId };
    }

    // Otherwise: single target slash
    const target = party[Math.floor(Math.random() * party.length)];
    const dmg    = target.takeDamage(this.current_stats.attack);
    return {
      ...gameState,
      lastLog:      `🐉 ${this.name} slashes ${target.name} for ${dmg} dmg!`,
      lastActorId:  this.id,
      lastTargetId: target.id
    };
  }
}


/* ============================================================
   ORC — extends Enemy
   Simple enemy — inherits default AI from Enemy.takeTurn().
   ============================================================ */
class Orc extends Enemy {
  constructor(id, name) {
    const baseStats = {
      hp: 100, maxHp: 100,
      mp: 0,   maxMp: 0,
      attack: 18, defense: 6,
      speed: 4,
      resistances: { fire: 'none', ice: 'none', lightning: 'none' }
    };
    super(id, name, baseStats);
    this.classLabel = 'Orc';
    this.emoji      = '👹';
  }
}


/* ============================================================
   BATTLE MANAGER
   Central controller — equivalent to "Pipeline" in the spec.
   Owns the ordered combatant queue and all execution logic.
   ============================================================ */
class BattleManager {
  constructor() {
    this.combatants        = [];  // Ordered array of Combatant instances
    this.turnQueue         = [];  // Sorted by speed (reorder() result)
    this.currentTurnIndex  = 0;
    this.roundNumber       = 1;

    // gameState: passed through executeTurn() and returned by takeTurn().
    // Equivalent to the string flowing between Modules in Pipeline.run().
    this.gameState = {
      combatants:   [],
      lastLog:      '',
      lastActorId:  null,
      lastTargetId: null,
      battleOver:   false,
      winner:       null
    };
  }

  // Pushes a combatant onto the queue; splices at position if specified.
  // Returns `this` for method chaining (just like Pipeline.addModule).
  addCombatant(combatant, position = null) {
    if (position !== null) {
      this.combatants.splice(position, 0, combatant);
    } else {
      this.combatants.push(combatant);
    }
    this.gameState.combatants = this.combatants;
    return this; // chainable
  }

  // Finds a combatant by string id and splices it out.
  removeCombatant(id) {
    const idx = this.combatants.findIndex(c => c.id === id);
    if (idx !== -1) this.combatants.splice(idx, 1);
    this.gameState.combatants = this.combatants;
  }

  // Accepts a combatant array and re-sorts turnQueue by speed descending.
  // Equivalent to Pipeline.reorder() re-sorting by provided ID array.
  reorder(combatants) {
    this.turnQueue = [...combatants].sort(
      (a, b) => b.current_stats.speed - a.current_stats.speed
    );
  }

  initTurnOrder() {
    this.reorder(this.combatants);
    this.currentTurnIndex = 0;
  }

  getCurrentCombatant() {
    return this.turnQueue[this.currentTurnIndex];
  }

  advanceTurn() {
    this.currentTurnIndex = (this.currentTurnIndex + 1) % this.turnQueue.length;
    if (this.currentTurnIndex === 0) this.roundNumber++;

    // Skip dead combatants (up to one full loop as guard)
    let guard = 0;
    while (!this.turnQueue[this.currentTurnIndex].isAlive() && guard < this.turnQueue.length) {
      this.currentTurnIndex = (this.currentTurnIndex + 1) % this.turnQueue.length;
      if (this.currentTurnIndex === 0) this.roundNumber++;
      guard++;
    }
  }

  checkBattleOver() {
    const friendliesAlive = this.combatants.filter(c => (c.isPlayer || c.isAlly) && c.isAlive()).length;
    const enemiesAlive    = this.combatants.filter(c => !c.isPlayer && !c.isAlly && c.isAlive()).length;
    if (friendliesAlive === 0) { this.gameState.battleOver = true; this.gameState.winner = 'enemies';  }
    if (enemiesAlive    === 0) { this.gameState.battleOver = true; this.gameState.winner = 'players'; }
    return this.gameState.battleOver;
  }

  // The main execution method — equivalent to Pipeline.run().
  // Calls validate() first; short-circuits on failure.
  // For player combatants, ability + target must be passed in.
  executeTurn(combatant, ability = null, target = null) {
    // validate() — fail early with a useful message
    if (!combatant.validate(this.gameState)) {
      this.advanceTurn();
      return { log: `${combatant.name} cannot act this turn!`, valid: false };
    }

    // For player characters, UIManager passes the chosen action here
    if (combatant.isPlayer && ability && target) {
      combatant.pendingAction = { ability, target };
    }

    // takeTurn() is the only interface BattleManager calls —
    // it never knows HOW a character deals damage, just that it returns state.
    try {
      const newState = combatant.takeTurn(this.gameState);
      this.gameState = { ...newState, combatants: this.combatants };
    } catch (err) {
      this.gameState.lastLog = `Error in ${combatant.name}'s turn: ${err.message}`;
    }

    this.checkBattleOver();
    if (!this.gameState.battleOver) this.advanceTurn();

    return { log: this.gameState.lastLog, valid: true };
  }
}


/* ============================================================
   UI MANAGER
   Handles all DOM rendering and player interaction.
   Calls combatant.render() for data, builds the DOM from it.
   ============================================================ */
class UIManager {
  constructor(battleManager) {
    this.bm             = battleManager;
    this.selectedAbility = null;
    this.targetingMode   = false;
    this.busy            = false;  // prevents double-clicks during animation
    this.ENEMY_DELAY     = 1000;
    this.ALLY_DELAY      = 700;
  }

  init() {
    this.renderAll();
    this.log('The battle begins! Lyra awaits your command.', 'system');
    this.scheduleNextTurn();
  }

  // ── Rendering ─────────────────────────────────────────────

  renderAll() {
    this.renderEnemyRow();
    this.renderPartyRow();
    this.renderTurnOrder();
    document.getElementById('round-display').textContent = `Round ${this.bm.roundNumber}`;
  }

  renderEnemyRow() {
    const row = document.getElementById('enemy-row');
    row.innerHTML = '';
    this.bm.combatants
      .filter(c => !c.isPlayer && !c.isAlly)
      .forEach(c => row.appendChild(this.buildPanel(c)));
  }

  renderPartyRow() {
    const row = document.getElementById('party-row');
    row.innerHTML = '';
    this.bm.combatants
      .filter(c => c.isPlayer || c.isAlly)
      .forEach(c => row.appendChild(this.buildPanel(c)));
  }

  // buildPanel() calls combatant.render() for data, then builds DOM.
  // This is the UIManager counterpart to the spec's render() method —
  // it loops through the stats rows just as the spec loops through
  // the options rows to build dropdowns.
  buildPanel(combatant) {
    const data    = combatant.render();           // Combatant.render() provides structured data
    const cs      = data.current_stats;
    const current = this.bm.getCurrentCombatant();
    const isEnemy = !combatant.isPlayer && !combatant.isAlly;
    const isCurrent = current && current.id === combatant.id;
    const canTarget  = this.targetingMode && isEnemy && combatant.isAlive();

    const panel = document.createElement('div');
    panel.id    = `panel-${combatant.id}`;
    panel.className = [
      'combatant-panel',
      isEnemy ? 'is-enemy' : (data.isAlly ? 'is-ally' : 'is-player'),
      isCurrent ? 'is-current-turn' : '',
      !combatant.isAlive() ? 'is-dead' : '',
      canTarget ? 'targetable' : ''
    ].filter(Boolean).join(' ');

    if (canTarget) {
      panel.addEventListener('click', () => this.handleTargetClick(combatant));
    }

    // HP bar colour responds to health percentage
    const hpPct  = (cs.hp / cs.maxHp) * 100;
    const hpClr  = hpPct > 50 ? 'var(--hp-high)' : hpPct > 25 ? 'var(--hp-mid)' : 'var(--hp-low)';
    const mpPct  = cs.maxMp > 0 ? (cs.mp / cs.maxMp) * 100 : 0;

    // Resistance badges — loop through the resistances row in current_stats,
    // exactly as the spec's render() loops through option rows
    let resBadges = '';
    if (cs.resistances) {
      const icons = { fire: '🔥', ice: '❄', lightning: '⚡' };
      for (const [elem, val] of Object.entries(cs.resistances)) {
        if (val && val !== 'none') {
          const cls   = val === 'immune' ? 'res-immune' : val === 'weak' ? 'res-weak' : 'res-half';
          const label = val.toUpperCase().slice(0, 3);
          resBadges  += `<span class="res-badge ${cls}" title="${elem}: ${val}">${icons[elem]}${label}</span>`;
        }
      }
    }

    panel.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-name">${data.name}</div>
          <div class="panel-class">${data.classLabel}</div>
        </div>
        <div class="panel-emoji">${data.emoji}</div>
      </div>
      <div class="stat-bars">
        <div class="stat-row">
          <span class="stat-label">HP</span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${hpPct}%;background:${hpClr}"></div>
          </div>
          <span class="stat-value">${cs.hp} / ${cs.maxHp}</span>
        </div>
        ${cs.maxMp > 0 ? `
        <div class="stat-row">
          <span class="stat-label">MP</span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${mpPct}%;background:var(--mp-blue)"></div>
          </div>
          <span class="stat-value">${cs.mp} / ${cs.maxMp}</span>
        </div>` : ''}
      </div>
      ${resBadges ? `<div class="panel-resistances">${resBadges}</div>` : ''}
      <div class="panel-status" id="status-${combatant.id}"></div>
    `;

    return panel;
  }

  renderTurnOrder() {
    const container = document.getElementById('turn-order');
    container.innerHTML = '';
    const current = this.bm.getCurrentCombatant();

    this.bm.turnQueue.forEach(c => {
      const isEnemy = !c.isPlayer && !c.isAlly;
      const token   = document.createElement('div');
      token.className = [
        'turn-token',
        isEnemy ? 'is-enemy' : (c.isAlly ? 'is-ally' : 'is-player'),
        current && current.id === c.id ? 'is-current' : '',
        !c.isAlive() ? 'is-dead' : ''
      ].filter(Boolean).join(' ');
      token.title       = `${c.name}  SPD ${c.current_stats.speed}`;
      token.textContent = c.name.substring(0, 3).toUpperCase();
      container.appendChild(token);
    });
  }

  // renderActionPanel() iterates the current character's options object —
  // one button per ability value — exactly as the spec's render() creates
  // one dropdown option per leaf value in the options object.
  renderActionPanel() {
    const current  = this.bm.getCurrentCombatant();
    const nameEl   = document.getElementById('action-actor-name');
    const btnsEl   = document.getElementById('action-buttons');
    const hintEl   = document.getElementById('action-hint');
    const panel    = document.getElementById('action-panel');

    const isActive = current && current.isPlayer && current.isAlive() && !this.bm.gameState.battleOver;
    panel.classList.toggle('panel-locked', !isActive);

    if (!isActive) {
      nameEl.textContent = '—';
      btnsEl.innerHTML   = '';
      hintEl.textContent = current && !current.isPlayer ? `${current.name} is acting...` : 'Waiting...';
      return;
    }

    nameEl.textContent = current.name;
    hintEl.textContent = this.targetingMode ? '🎯 Click an enemy to target!' : 'Choose an action ▾';
    btnsEl.innerHTML   = '';

    // Loop through every row of the options object (spec pattern)
    const options = current.getOptions();
    for (const rowKey of Object.keys(options)) {
      const row = options[rowKey];
      // Loop through each category in the row
      for (const [_category, abilityArray] of Object.entries(row)) {
        // Loop through the leaf array values — create a button for each
        abilityArray.forEach(abilityName => {
          const cost     = current.mpCosts?.[abilityName] ?? 0;
          const canAfford = current.current_stats.mp >= cost;

          const btn = document.createElement('button');
          btn.className = 'ability-btn';
          btn.disabled  = !canAfford || this.busy;
          btn.innerHTML = `
            <span>${abilityName}</span>
            <span class="ability-cost ${cost === 0 ? 'free' : ''}">${cost > 0 ? `${cost}MP` : '—'}</span>
          `;
          btn.addEventListener('click', () => this.handleAbilityClick(abilityName, current));
          btnsEl.appendChild(btn);
        });
      }
    }
  }

  // ── Player Interaction ────────────────────────────────────

  handleAbilityClick(abilityName, combatant) {
    if (this.busy) return;
    this.selectedAbility = abilityName;

    const selfTargeted = abilityName === 'Heal' || abilityName === 'Guard';
    if (selfTargeted) {
      this.executePlayerTurn(combatant, abilityName, combatant);
    } else {
      // Enter targeting mode — enemy panels become clickable
      this.targetingMode = true;
      this.renderEnemyRow();
      document.getElementById('action-hint').textContent = '🎯 Click an enemy to target!';
    }
  }

  handleTargetClick(enemy) {
    if (!this.targetingMode) return;
    const player = this.bm.getCurrentCombatant();
    this.targetingMode = false;
    this.executePlayerTurn(player, this.selectedAbility, enemy);
  }

  executePlayerTurn(combatant, ability, target) {
    this.busy = true;
    const result = this.bm.executeTurn(combatant, ability, target);
    this.log(result.log, 'player');
    this.animateLastAction();

    setTimeout(() => {
      this.renderAll();
      this.renderActionPanel();
      this.busy = false;
      this.gameState.battleOver ? this.showResult() : this.scheduleNextTurn();
    }, 350);
  }

  // ── Turn Scheduling ───────────────────────────────────────

  scheduleNextTurn() {
    if (this.bm.gameState.battleOver) { this.showResult(); return; }

    const current = this.bm.getCurrentCombatant();
    if (!current) return;

    // If combatant is dead, skip immediately
    if (!current.isAlive()) {
      this.bm.advanceTurn();
      this.scheduleNextTurn();
      return;
    }

    this.renderTurnOrder();
    document.getElementById('round-display').textContent = `Round ${this.bm.roundNumber}`;

    if (current.isPlayer) {
      // Player's turn — render action panel, wait for click
      this.renderActionPanel();
    } else {
      // AI turn (enemy or ally warrior) — auto-execute after a delay
      const delay = current.isAlly ? this.ALLY_DELAY : this.ENEMY_DELAY;
      document.getElementById('action-panel').classList.add('panel-locked');
      document.getElementById('action-hint').textContent = `${current.name} is acting...`;
      setTimeout(() => this.executeAITurn(current), delay);
    }
  }

  executeAITurn(combatant) {
    const result = this.bm.executeTurn(combatant);
    const type   = combatant.isAlly ? 'ally' : 'enemy';
    this.log(result.log, type);
    this.animateLastAction();

    setTimeout(() => {
      this.renderAll();
      this.renderActionPanel();
      this.gameState.battleOver ? this.showResult() : this.scheduleNextTurn();
    }, 420);
  }

  // ── Animations ────────────────────────────────────────────

  animateLastAction() {
    const id = this.bm.gameState.lastTargetId;
    if (!id) return;
    const el = document.getElementById(`panel-${id}`);
    if (!el) return;
    el.classList.remove('anim-shake', 'anim-flash');
    void el.offsetWidth; // force reflow to restart animation
    el.classList.add('anim-shake', 'anim-flash');
    setTimeout(() => el.classList.remove('anim-shake', 'anim-flash'), 400);
  }

  // ── Logging ───────────────────────────────────────────────

  log(msg, type = 'system') {
    if (!msg) return;
    const logEl = document.getElementById('battle-log');
    const entry = document.createElement('div');
    entry.className   = `log-entry log-${type}`;
    entry.textContent = msg;
    logEl.appendChild(entry);
    logEl.scrollTop   = logEl.scrollHeight;
  }

  // ── End Screen ────────────────────────────────────────────

  showResult() {
    const overlay = document.getElementById('overlay');
    const title   = document.getElementById('overlay-title');
    const msg     = document.getElementById('overlay-msg');
    const won     = this.bm.gameState.winner === 'players';

    overlay.style.display = 'flex'; // show regardless of CSS file loading
    overlay.classList.remove('hidden');
    title.textContent = won ? '⚔ Victory!' : '☠ Defeat';
    title.style.color = won ? 'var(--gold)' : 'var(--enemy-red)';
    msg.textContent   = won
      ? 'Your party vanquished all foes. Glory is yours!'
      : 'Your party has fallen. The darkness prevails...';
    this.log(won ? '=== VICTORY ===' : '=== DEFEAT ===', 'system');
  }

  // Convenience getter
  get gameState() { return this.bm.gameState; }
}


/* ============================================================
   INITIALIZATION
   Demonstrates addCombatant() chaining and the full pipeline.
   ============================================================ */
function initBattle() {
  const bm = new BattleManager();

  // Chain addCombatant() calls — equivalent to Pipeline.addModule()
  bm.addCombatant(new Mage('mage-1',     'Lyra'))    // SPD 9 — acts first
    .addCombatant(new Warrior('war-1',   'Brom'))    // SPD 5 — AI ally
    .addCombatant(new Dragon('dragon-1', 'Ignis'))   // SPD 7 — acts second
    .addCombatant(new Orc('orc-1',       'Gruk'));   // SPD 4 — acts last

  // reorder() sorts the turn queue by speed: Lyra > Ignis > Brom > Gruk
  bm.initTurnOrder();

  const ui = new UIManager(bm);
  window._ui = ui; // expose for restart
  window._bm = bm;
  ui.init();
}

function restartBattle() {
  document.getElementById('overlay').style.display = 'none';
  document.getElementById('overlay').classList.add('hidden');
  document.getElementById('battle-log').innerHTML = '';
  initBattle();
}

document.addEventListener('DOMContentLoaded', () => {
  // Wire the restart button in JS — avoids inline onclick scope issues
  document.getElementById('play-again-btn').addEventListener('click', restartBattle);
  initBattle();
});