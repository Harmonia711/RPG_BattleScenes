'use strict';

// ── COMBATANT (Abstract Base Class) ──────────────────────────
class Combatant {
  constructor(id, name, hp, defense, speed) {

    // If someone is trying to instantiate this exact class directly, stop them.
    if (new.target === Combatant) throw new Error('Combatant is abstract.'); 
    this.id = id; this.name = name;
    this.hp = hp; this.maxHp = hp;
    this.defense = defense; this.speed = speed;
  }
  //takeTurn is an abstract method, exists only to be overridden by subclasses. Mage subclass must implement their own takeTurn
  takeTurn(gameState) { throw new Error(`${this.constructor.name} must implement takeTurn().`); }
  
  // Can this character be in a legal state to act (Take a turn/battle)? true/false. False if frozen, stunned, asleep, etc.
  validate()          { return this.hp > 0; } 
  
  
  isAlive()           { return this.hp > 0; } // Is this character alive? true/false
  
  takeDamage(amount)  { 
    const dmg = Math.max(1, amount - this.defense); // Every hit deals at LEAST 1 damage. 
    this.hp = Math.max(0, this.hp - dmg); // Damage cannot be negative.
    return dmg; 
    }
}

// ── CHARACTER (extends Combatant) ─────────────────────────────
class Character extends Combatant {
  constructor(id, name, hp, defense, speed) {
    super(id, name, hp, defense, speed);
    this.isPlayer      = true;
    this.pendingAction = null; // set by UI before takeTurn() is called. null means no action chosen yet. Used to hold a queued action.
    this.options       = {};   // ability rows — UI reads this to build buttons
  }
  useAbility(ability, target, gameState) { throw new Error(`${this.constructor.name} must implement useAbility().`); }
  
  // This is the method BattleManager calls. It does 3 things:
  takeTurn(gameState) { 
    if (!this.pendingAction) return { ...gameState, log: `${this.name} does nothing.` }; // Guards against being called before player has picked anything. Makes sure player chooses action before turn ends. 
    const { ability, target } = this.pendingAction; // sets ability and target to pendingAction.
    this.pendingAction = null; // Clears out pendingAction for a clean slate next turn.
    return this.useAbility(ability, target, gameState); // Sends out ability, target, gameState out to the subclass. 
  }
}

// ── ENEMY (extends Combatant) ─────────────────────────────────
class Enemy extends Combatant {
  constructor(id, name, hp, attack, defense, speed) {
    super(id, name, hp, defense, speed);
    this.isPlayer = false; this.attack = attack; // Enemy attacks with flat damage number for now.
  }
  takeTurn(gameState) { // AI: attack the first living player
    const target = gameState.combatants.find(c => c.isPlayer && c.isAlive()); // return first alive player and attacks them.
    if (!target) return gameState; // If all players are dead, send alert to BattleManager to display a Game Over screen.
    const dmg = target.takeDamage(this.attack);
    return { ...gameState, log: `${this.name} attacks ${target.name} for ${dmg} damage!` };
  }
}

// ── MAGE (extends Character) ──────────────────────────────────
class Mage extends Character {
  constructor(id, name) {
    super(id, name, 80, 3, 9); // 80 HP, 3 defense, 9 speed.
    this.mp = 30; this.maxMp = 30; // 30 Magic Points. Defined here because not every character needs MP in our case.
    this.options    = { row1: { spell: ['Fireball', 'Ice Shard', 'Heal'] } };
    this.mpCosts    = { Fireball: 10, 'Ice Shard': 0, Heal: 8 }; // Like a dictionary tying spells to MP costs.
    this.spellPower = { Fireball: 50, 'Ice Shard': 18, Heal: 22 }; // Like a dictionary tying spells to damage numbers.
  }
  useAbility(ability, target, gameState) {
    if (this.mp < this.mpCosts[ability]) return { ...gameState, log: `${this.name} is out of MP!` };
    this.mp -= this.mpCosts[ability]; // Subtract MP from Mage based on chosen ability.
    if (ability === 'Heal') {
      const gained = Math.min(this.spellPower.Heal, this.maxHp - this.hp);
      this.hp += gained;
      return { ...gameState, log: `${this.name} casts Heal and restores ${gained} HP!` };
    }
    const dmg = target.takeDamage(this.spellPower[ability]);
    return { ...gameState, log: `${this.name} casts ${ability} on ${target.name} for ${dmg} damage!` };
  }
}

// ── ORC (extends Enemy) ───────────────────────────────────────
class Orc extends Enemy {
  constructor(id, name) { super(id, name, 100, 15, 5, 4); }
}

// ── BATTLE MANAGER ────────────────────────────────────────────
class BattleManager {
  constructor() {
    this.combatants = []; // ordered array of every combatant
    this.turnIndex  = 0; // Pointer to array to determine who is acting when. 
    this.gameState  = { combatants: [], log: '', battleOver: false, winner: null }; // gameState flows through every takeTurn() method call. Carries log and battle state flags for battleOver and winner.
  }
  addCombatant(c) { 
    this.combatants.push(c);   // Push new combatant onto the combatants array. 
    this.gameState.combatants = this.combatants; // Syncs gameState list to battleManager combatants list
    return this; 
    }
  
  buildTurnOrder() {
     this.combatants.sort((a, b) => b.speed - a.speed);
     // Sorts combatants based on speed value to determine who goes first. 
    }
  
  current(){ 
    return this.combatants[this.turnIndex]; // Returns whoever is acting right now. Helps decide what to show when the current combatant is taking their turn. 
    }
  
  nextTurn(){ 
    // Advance turnIndex pointer by one, looping back to 0 with % operator. 
    this.turnIndex = (this.turnIndex + 1) % this.combatants.length; 
    // 2 combatants means 0 -> 1 -> 0 -> 1...
    }
  
  checkOver() {
    // TWO symmetric checks - one per side of the battle.
    // some() returns true if at least one combatant matches the condition, so wrapping it in ! means "nobody on this side is still alive."
    if (!this.combatants.some(c =>  c.isPlayer && c.isAlive())) { this.gameState.battleOver = true; this.gameState.winner = 'enemies'; }
    
    // Each check sets battleOver = true and records winner independently, allowing a draw if they kill each other simultaneously.
    if (!this.combatants.some(c => !c.isPlayer && c.isAlive())) { this.gameState.battleOver = true; this.gameState.winner = 'players'; }
    
    // Returns true/false flag so executeTurn() can read the result in one line.
    return this.gameState.battleOver;
  }

  // THE CORE OF THE ENGINE! executeTurn()
  executeTurn(combatant, ability = null, target = null) {
    // If combatant cannot act (dead, stunned, etc.), the turn is skipped by advancing index (using nextTurn() and returns immediately, looping to next iteration of executeTurn())
    if (!combatant.validate()) { this.nextTurn(); return `${combatant.name} cannot act!`; }
    
    // Only sets pendingAction for players. Enemies act immediately based on "AI".
    if (combatant.isPlayer) combatant.pendingAction = { ability, target };
    
    // BattleManager doesn't know or care whether combatant is a Mage or an Orc. It just calls takeTurn() and gets a new gameState back.
    // All spell logic, all AI targeting, all damage calculation happens inside combatant's own class, invisible to BattleManager. 
    const result = combatant.takeTurn(this.gameState); // only interface BattleManager calls
    
    // Replaces gameState with returned result, but forces combatants back to the live array.
    /*
    result is the object returned by combatant.takeTurn().
    The spread operator ...result copies every key-value pair out of that object into the new one being built. 
    */
    this.gameState = { ...result, combatants: this.combatants };
    // equivalent to writing this:
    /*
        this.gameState = {
        combatants: result.combatants, // copied from result first.
        log: result.log,
        battleOver: result.battleOver,
        winner: result.winner,
        combatants: this.combatants // then immediately overwritten.
        }   
    */
   // ...result brings in EVERYTHING takeTurn() decided, and combatants: this.combatants says "EXCEPT for the fighter list, just always use my list."
    

   // Checks for a winner after every turn. If the battle is over, nextTurn() is skipped, freezing turnIndex on the combatant who just delivered the final blow.
    this.checkOver();
    if (!this.gameState.battleOver) this.nextTurn();
    return this.gameState.log; // The log message is returned to UI to display in the battle log.
  }
}

// ── UI ────────────────────────────────────────────────────────
let bm;
const player = () => bm.combatants.find(c =>  c.isPlayer);
const enemy  = () => bm.combatants.find(c => !c.isPlayer);

function renderAll() {
  renderPanel('player-panel', player());
  renderPanel('enemy-panel',  enemy());
  renderButtons();
  document.getElementById('round-display').textContent = `${bm.current().name}'s Turn`;
}

function renderPanel(id, c) {
  const hpPct = (c.hp / c.maxHp) * 100;
  const hpClr = hpPct > 50 ? 'var(--hp-high)' : hpPct > 25 ? 'var(--hp-mid)' : 'var(--hp-low)';
  document.getElementById(id).className = `combatant-panel ${c.isPlayer ? 'is-player' : 'is-enemy'} ${bm.current()?.id === c.id ? 'is-current-turn' : ''} ${c.isAlive() ? '' : 'is-dead'}`;
  document.getElementById(id).innerHTML = `
    <div class="panel-header">
      <div><div class="panel-name">${c.name}</div><div class="panel-class">${c.constructor.name}</div></div>
      <div class="panel-emoji">${c.isPlayer ? 'PLAYER:' : 'ENEMY'}</div>
    </div>
    <div class="stat-bars">
      <div class="stat-row"><span class="stat-label">HP</span>
        <div class="bar-track"><div class="bar-fill" style="width:${hpPct}%;background:${hpClr}"></div></div>
        <span class="stat-value">${c.hp} / ${c.maxHp}</span></div>
      ${c.mp !== undefined ? `<div class="stat-row"><span class="stat-label">MP</span>
        <div class="bar-track"><div class="bar-fill mp-bar" style="width:${(c.mp/c.maxMp)*100}%"></div></div>
        <span class="stat-value">${c.mp} / ${c.maxMp}</span></div>` : ''}
    </div>
    <div class="panel-status">${c.isAlive() ? '' : 'Defeated'}</div>`;
}

function renderButtons() {
  // Iterate the options object to build one button per ability — mirrors spec's render() loop
  const btns = document.getElementById('action-buttons');
  btns.innerHTML = '';
  document.getElementById('action-hint').textContent = bm.current()?.isPlayer ? 'Choose an action ▾' : 'Enemy is acting...';
  if (!bm.current()?.isPlayer || bm.gameState.battleOver) return;
  for (const row of Object.values(player().options))
    for (const abilities of Object.values(row))
      abilities.forEach(name => {
        const cost = player().mpCosts?.[name] ?? 0;
        const btn  = document.createElement('button');
        btn.className = 'ability-btn'; btn.disabled = player().mp < cost;
        btn.innerHTML = `<span>${name}</span><span class="ability-cost ${cost ? '' : 'free'}">${cost ? cost + 'MP' : '—'}</span>`;
        btn.onclick   = () => takeTurn(name);
        btns.appendChild(btn);
      });
}

function log(msg, type) {
  const el = document.createElement('div');
  el.className = `log-entry log-${type}`; el.textContent = msg;
  const logEl = document.getElementById('battle-log');
  logEl.appendChild(el); logEl.scrollTop = logEl.scrollHeight;
}

function takeTurn(ability) {
  log(bm.executeTurn(player(), ability, enemy()), 'player');
  if (bm.gameState.battleOver) { renderAll(); return endBattle(); }
  log(bm.executeTurn(enemy()), 'enemy');
  renderAll();
  if (bm.gameState.battleOver) endBattle();
}

function endBattle() {
  const won = bm.gameState.winner === 'players';
  document.getElementById('overlay-title').textContent = won ? 'Victory!' : 'Defeat';
  document.getElementById('overlay-title').style.color = won ? 'var(--gold)' : 'var(--enemy-red)';
  document.getElementById('overlay-msg').textContent   = won ? 'The enemy has been defeated!' : 'Your party has fallen...';
  const overlay = document.getElementById('overlay');
  overlay.style.display = 'flex'; overlay.classList.remove('hidden');
}

function initBattle() {
  bm = new BattleManager();
  bm.addCombatant(new Mage('m1', 'Mr. Gardner')).addCombatant(new Orc('o1', 'Gruk'));
  bm.buildTurnOrder();
  document.getElementById('battle-log').innerHTML = '';
  document.getElementById('overlay').style.display = 'none';
  document.getElementById('overlay').classList.add('hidden');
  log('Battle start! Mr. Gardner acts first.', 'system');
  renderAll();
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('play-again-btn').addEventListener('click', initBattle);
  initBattle();
});