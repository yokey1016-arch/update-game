(function () {
  "use strict";

  const STORAGE_KEY = "noCooldownMvpSave";
  const BASE_WALL_HP = 100;
  const LANES = [0.22, 0.5, 0.78];

  const upgradeConfig = {
    weapon: { label: "武器", max: 4, costs: [0, 50, 100, 180] },
    speed: { label: "攻速", max: 3, costs: [0, 60, 120] },
    cooldown: { label: "冷却", max: 3, costs: [0, 70, 140] }
  };

  const skillConfig = {
    rain: { name: "火雨术", damage: 34, cooldownByLevel: [0, 8, 6.5, 5] }
  };

  const levelConfigs = {
    1: { id: 1, name: "新手怪潮", reward: 80, firstReward: 50, spawnGap: 760, upgradeKills: [5], monsters: [{ type: "slime", count: 12, hp: 34, speed: 32, wallDamage: 4, coin: 4 }] },
    2: { id: 2, name: "高速突袭", reward: 120, firstReward: 80, spawnGap: 540, upgradeKills: [5, 10], monsters: [{ type: "slime", count: 12, hp: 44, speed: 44, wallDamage: 5, coin: 5 }, { type: "fast", count: 8, hp: 30, speed: 74, wallDamage: 6, coin: 6 }, { type: "elite", count: 2, hp: 64, speed: 39, wallDamage: 8, coin: 10 }] }
  };

  const runUpgradePool = [
    { id: "power", icon: "⚔", name: "火力增强", desc: "本局攻击力 +30%", rarity: "rare", apply: (run) => { run.attackMultiplier *= 1.3; } },
    { id: "speed", icon: "➹", name: "极速施法", desc: "本局攻击速度 +25%", rarity: "rare", apply: (run) => { run.fireRateMultiplier *= 0.75; } },
    { id: "cooldown", icon: "⌛", name: "冷却压缩", desc: "本局火雨术 CD -20%", rarity: "epic", apply: (run) => { run.skillCdMultiplier *= 0.8; } },
    { id: "pierce", icon: "✦", name: "穿透魔弹", desc: "子弹可以穿透 1 个怪物", rarity: "epic", apply: (run) => { run.bulletPierce += 1; } },
    { id: "burst", icon: "✹", name: "爆裂魔弹", desc: "普攻命中后产生小爆炸", rarity: "epic", apply: (run) => { run.bulletExplosion = true; } },
    { id: "greed", icon: "●", name: "金币贪婪", desc: "本局怪物掉落金币 +50%", rarity: "rare", apply: (run) => { run.coinMultiplier *= 1.5; } },
    { id: "rain", icon: "🔥", name: "火雨强化", desc: "本局火雨术伤害 +40%", rarity: "legend", apply: (run) => { run.fireRainMultiplier *= 1.4; } },
    { id: "repair", icon: "♥", name: "城墙修复", desc: "立即恢复城墙 20 点血量", rarity: "rare", apply: (run, battleState) => { battleState.wallHp = Math.min(BASE_WALL_HP, battleState.wallHp + 20); } },
    { id: "slow", icon: "❄", name: "霜火减速", desc: "普攻命中后减速 20%，持续 1.5 秒", rarity: "epic", apply: (run) => { run.slowOnHit = true; } }
  ];

  function createRunState() {
    return {
      kills: 0,
      selectedBuffs: [],
      triggeredUpgrades: [],
      attackMultiplier: 1,
      fireRateMultiplier: 1,
      skillCdMultiplier: 1,
      bulletPierce: 0,
      bulletExplosion: false,
      coinMultiplier: 1,
      fireRainMultiplier: 1,
      slowOnHit: false
    };
  }

  const defaultSave = { gold: 0, highestLevel: 0, weaponLevel: 1, speedLevel: 1, cooldownLevel: 1, firstClear1: false, firstClear2: false };
  const $ = (id) => document.getElementById(id);
  let save = loadSave();
  let battle = null;
  let lastFrame = 0;
  let toastTimer = 0;

  const els = {
    homeScreen: $("homeScreen"), levelScreen: $("levelScreen"), battleScreen: $("battleScreen"), homePower: $("homePower"), homeGold: $("homeGold"), topGold: $("topGold"), levelGold: $("levelGold"), homeWeapon: $("homeWeapon"), homeCooldown: $("homeCooldown"),
    battleLevelName: $("battleLevelName"), wallHp: $("wallHp"), wallHpBar: $("wallHpBar"), monsterRemain: $("monsterRemain"), battleGold: $("battleGold"), battleField: $("battleField"), battleMage: $("battleMage"), buffTray: $("buffTray"),
    entities: $("entities"), effects: $("effects"), screenShake: $("screenShake"), skillButton: $("skillButton"), skillCdText: $("skillCdText"), upgradeModal: $("upgradeModal"),
    runUpgradeModal: $("runUpgradeModal"), runUpgradeChoices: $("runUpgradeChoices"),
    resultModal: $("resultModal"), resultCard: $("resultCard"), resultEmblem: $("resultEmblem"), resultTitle: $("resultTitle"), resultDesc: $("resultDesc"), resultReward: $("resultReward"),
    resultPower: $("resultPower"), resultHome: $("resultHome"), resultNext: $("resultNext"), upgradeMessage: $("upgradeMessage"), weaponLevelText: $("weaponLevelText"),
    speedLevelText: $("speedLevelText"), cooldownLevelText: $("cooldownLevelText"), weaponAttr: $("weaponAttr"), speedAttr: $("speedAttr"), cooldownAttr: $("cooldownAttr"),
    weaponNext: $("weaponNext"), speedNext: $("speedNext"), cooldownNext: $("cooldownNext"), upgradePower: $("upgradePower"), upgradeGain: $("upgradeGain"), toast: $("toast")
  };

  function loadSave() {
    try { return { ...defaultSave, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; }
    catch (error) { return { ...defaultSave }; }
  }

  function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); }
  function getPower() { return 100 + save.weaponLevel * 80 + save.speedLevel * 60 + save.cooldownLevel * 70; }
  function getAttackDamage() { return Math.round((12 + (save.weaponLevel - 1) * 9) * (battle?.runState?.attackMultiplier || 1)); }
  function getAttackInterval() { return Math.max(260, Math.round((700 - (save.speedLevel - 1) * 170) * (battle?.runState?.fireRateMultiplier || 1))); }
  function getBaseCooldown() { return skillConfig.rain.cooldownByLevel[save.cooldownLevel]; }
  function getCooldown() { return Number((getBaseCooldown() * (battle?.running ? battle.runState.skillCdMultiplier : 1)).toFixed(1)); }

  function setScreen(name) {
    els.homeScreen.classList.toggle("active", name === "home");
    els.levelScreen.classList.toggle("active", name === "levels");
    els.battleScreen.classList.toggle("active", name === "battle");
  }

  function updateHome() {
    els.homePower.textContent = getPower();
    els.homeGold.textContent = save.gold;
    els.topGold.textContent = save.gold;
    els.levelGold.textContent = save.gold;
    els.homeWeapon.textContent = `武器 Lv.${save.weaponLevel}`;
    els.homeCooldown.textContent = `${getBaseCooldown()}秒`;
    els.weaponLevelText.textContent = `Lv.${save.weaponLevel}`;
    els.speedLevelText.textContent = `Lv.${save.speedLevel}`;
    els.cooldownLevelText.textContent = `Lv.${save.cooldownLevel}`;
    els.weaponAttr.textContent = `攻击力 +${save.weaponLevel * 6}%`;
    els.speedAttr.textContent = `攻击速度 +${(save.speedLevel - 1) * 15}%`;
    els.cooldownAttr.textContent = `火雨术 CD -${(save.cooldownLevel - 1) * 15}%`;
    els.weaponNext.textContent = save.weaponLevel < upgradeConfig.weapon.max ? `下一等级：攻击力 +${(save.weaponLevel + 1) * 6}%` : "已达到最高等级";
    els.speedNext.textContent = save.speedLevel < upgradeConfig.speed.max ? `下一等级：攻击速度 +${save.speedLevel * 15}%` : "已达到最高等级";
    els.cooldownNext.textContent = save.cooldownLevel < upgradeConfig.cooldown.max ? `下一等级：火雨术 CD -${save.cooldownLevel * 15}%` : "已达到最高等级";
    els.upgradePower.textContent = getPower();
    els.upgradeGain.textContent = `+${getNextUpgradeGain()}`;
    els.upgradeMessage.textContent = `当前金币：${save.gold}`;

    document.querySelectorAll("[data-level-status]").forEach((status) => {
      const level = Number(status.dataset.levelStatus);
      status.textContent = save.highestLevel >= level ? "已通关" : "可挑战";
      status.classList.toggle("cleared", save.highestLevel >= level);
    });
    document.querySelectorAll("[data-upgrade]").forEach((btn) => {
      const type = btn.dataset.upgrade;
      const level = save[`${type}Level`];
      const config = upgradeConfig[type];
      btn.disabled = level >= config.max;
      btn.textContent = level >= config.max ? "已满级" : `${config.costs[level]} 金币`;
    });
  }

  function getNextUpgradeGain() {
    if (save.weaponLevel < upgradeConfig.weapon.max) return 80;
    if (save.speedLevel < upgradeConfig.speed.max) return 60;
    if (save.cooldownLevel < upgradeConfig.cooldown.max) return 70;
    return 0;
  }

  function showToast(text) {
    clearTimeout(toastTimer);
    els.toast.textContent = text;
    els.toast.classList.remove("hidden");
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 1700);
  }
  function openModal(modal) { modal.classList.remove("hidden"); }
  function closeModal(modal) { modal.classList.add("hidden"); }

  function buildMonsterQueue(config) {
    const queue = [];
    config.monsters.forEach((group) => { for (let i = 0; i < group.count; i += 1) queue.push({ ...group }); });
    return queue.sort(() => Math.random() - 0.5);
  }

  function startLevel(levelId) {
    const config = levelConfigs[levelId];
    if (!config) return;
    els.entities.innerHTML = "";
    els.effects.innerHTML = "";
    closeModal(els.resultModal);
    setScreen("battle");
    battle = {
      config, running: true, wallHp: BASE_WALL_HP, monsters: [], bullets: [], queue: buildMonsterQueue(config), killed: 0,
      total: config.monsters.reduce((sum, item) => sum + item.count, 0), spawned: 0, nextSpawn: 0, nextAttack: 0, skillReadyAt: 0, rewardGold: 0,
      playerX: els.battleField.clientWidth / 2,
      dragging: false,
      paused: false,
      runState: createRunState()
    };
    lastFrame = performance.now();
    updatePlayerPosition();
    updateBuffTray();
    updateBattleHud();
    requestAnimationFrame(loop);
  }

  function spawnMonster(now) {
    if (!battle.queue.length) return;
    const field = els.battleField.getBoundingClientRect();
    const template = battle.queue.shift();
    const lane = battle.spawned % LANES.length;
    const node = document.createElement("div");
    node.className = `monster ${template.type} ${template.type === "fast" ? "fast" : ""}`;
    node.innerHTML = "<span class=\"monster-hp\"><i></i></span><b class=\"monster-body\"><i></i></b><em class=\"monster-shadow\"></em>";
    els.entities.appendChild(node);
    battle.monsters.push({
      node, hpBar: node.querySelector("i"), hp: template.hp, maxHp: template.hp, speed: template.speed, wallDamage: template.wallDamage, coin: template.coin,
      x: field.width * LANES[lane], y: 44 - (battle.spawned % 2) * 18, attackTimer: now + 600, alive: true
    });
    battle.spawned += 1;
  }

  function loop(now) {
    if (!battle || !battle.running) return;
    const dt = Math.min(0.04, (now - lastFrame) / 1000);
    lastFrame = now;
    if (battle.paused) {
      updateSkillButton(now);
      requestAnimationFrame(loop);
      return;
    }
    if (now >= battle.nextSpawn && battle.queue.length) {
      spawnMonster(now);
      battle.nextSpawn = now + battle.config.spawnGap;
    }
    updateMonsters(dt, now);
    updateBullets(dt);
    autoAttack(now);
    updateSkillButton(now);
    updateBattleHud();
    checkBattleEnd();
    if (battle && battle.running) requestAnimationFrame(loop);
  }

  function updateMonsters(dt, now) {
    const wallY = els.battleField.clientHeight - 106;
    battle.monsters.forEach((monster) => {
      if (!monster.alive) return;
      const slow = monster.slowUntil && now < monster.slowUntil ? 0.8 : 1;
      if (monster.y < wallY) monster.y += monster.speed * slow * dt;
      else if (now >= monster.attackTimer) {
        battle.wallHp = Math.max(0, battle.wallHp - monster.wallDamage);
        monster.attackTimer = now + 850;
        addFloatText(monster.x, wallY + 16, `城墙 -${monster.wallDamage}`, "skill");
        els.screenShake.classList.add("wall-hit");
        setTimeout(() => els.screenShake.classList.remove("wall-hit"), 180);
      }
      monster.node.style.left = `${monster.x}px`;
      monster.node.style.top = `${monster.y}px`;
    });
  }

  function autoAttack(now) {
    if (now < battle.nextAttack) return;
    const field = els.battleField.getBoundingClientRect();
    const node = document.createElement("div");
    node.className = `bullet ${save.weaponLevel >= 3 ? "big" : ""}`;
    els.entities.appendChild(node);
    const target = chooseTarget();
    battle.bullets.push({
      node,
      x: battle.playerX,
      y: field.height - 104,
      target,
      vx: 0,
      vy: -560,
      speed: 560,
      damage: getAttackDamage(),
      pierceLeft: battle.runState.bulletPierce
    });
    battle.nextAttack = now + getAttackInterval();
  }

  function chooseTarget() {
    return battle.monsters
      .filter((monster) => monster.alive)
      .map((monster) => ({
        monster,
        score: Math.abs(monster.x - battle.playerX) * 1.75 - monster.y * 0.72
      }))
      .sort((a, b) => a.score - b.score)[0]?.monster || null;
  }

  function updateBullets(dt) {
    battle.bullets = battle.bullets.filter((bullet) => {
      if (!bullet.target || !bullet.target.alive) {
        bullet.y += bullet.vy * dt;
        bullet.node.style.left = `${bullet.x}px`;
        bullet.node.style.top = `${bullet.y}px`;
        if (bullet.y < -30) { bullet.node.remove(); return false; }
        return true;
      }
      const dx = bullet.target.x - bullet.x;
      const dy = bullet.target.y - bullet.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      if (distance < 18) {
        addHitSpark(bullet.target.x, bullet.target.y);
        if (battle.runState.bulletExplosion) explodeBullet(bullet.target.x, bullet.target.y, bullet.damage * 0.45);
        if (battle.runState.slowOnHit) bullet.target.slowUntil = performance.now() + 1500;
        damageMonster(bullet.target, bullet.damage, "hit");
        if (bullet.pierceLeft > 0) {
          bullet.pierceLeft -= 1;
          bullet.target = chooseNextPierceTarget(bullet.target, bullet.x, bullet.y);
          if (bullet.target) return true;
        }
        bullet.node.remove();
        return false;
      }
      bullet.x += (dx / distance) * bullet.speed * dt;
      bullet.y += (dy / distance) * bullet.speed * dt;
      bullet.node.style.left = `${bullet.x}px`;
      bullet.node.style.top = `${bullet.y}px`;
      return true;
    });
  }

  function chooseNextPierceTarget(previous, x, y) {
    return battle.monsters
      .filter((monster) => monster.alive && monster !== previous && monster.y < y + 12)
      .sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - (Math.abs(b.x - x) + Math.abs(b.y - y)))[0] || null;
  }

  function explodeBullet(x, y, damage) {
    addExplosion(x, y);
    battle.monsters
      .filter((monster) => monster.alive && Math.hypot(monster.x - x, monster.y - y) < 58)
      .forEach((monster) => damageMonster(monster, Math.max(4, Math.round(damage)), "hit"));
  }

  function damageMonster(monster, damage, type) {
    if (!monster.alive) return;
    monster.hp -= damage;
    monster.hpBar.style.width = `${Math.max(0, monster.hp / monster.maxHp * 100)}%`;
    addFloatText(monster.x, monster.y - 27, `-${damage}`, type);
    if (monster.hp <= 0) killMonster(monster);
  }

  function killMonster(monster) {
    if (!monster.alive) return;
    monster.alive = false;
    battle.killed += 1;
    battle.runState.kills += 1;
    battle.rewardGold += Math.round(monster.coin * battle.runState.coinMultiplier);
    addFloatText(monster.x, monster.y - 5, `● +${monster.coin}`, "coin");
    monster.node.classList.add("defeated");
    setTimeout(() => monster.node.remove(), 300);
    maybeOfferRunUpgrade();
  }

  function castSkill() {
    if (!battle || !battle.running) return;
    const now = performance.now();
    if (now < battle.skillReadyAt) return;
    battle.skillReadyAt = now + getCooldown() * 1000;
    els.screenShake.classList.add("shaking");
    setTimeout(() => els.screenShake.classList.remove("shaking"), 450);
    const living = battle.monsters.filter((monster) => monster.alive);
    const field = els.battleField.getBoundingClientRect();
    const targets = living.length ? living : Array.from({ length: 7 }, () => ({ x: 40 + Math.random() * (field.width - 80), y: 100 + Math.random() * (field.height - 230) }));
    targets.forEach((target, index) => {
      setTimeout(() => {
        addFireball(target.x, target.y);
        setTimeout(() => {
          addExplosion(target.x, target.y);
          if (target.alive) damageMonster(target, Math.round((skillConfig.rain.damage + (save.weaponLevel - 1) * 4) * battle.runState.fireRainMultiplier), "skill");
        }, 520);
      }, index * 55);
    });
    updateSkillButton(now);
  }

  function addFireball(x, y) {
    const node = document.createElement("div");
    node.className = "fireball";
    node.style.left = `${x}px`;
    node.style.setProperty("--impact-y", `${y}px`);
    els.effects.appendChild(node);
    setTimeout(() => node.remove(), 720);
  }

  function addExplosion(x, y) {
    const node = document.createElement("div");
    node.className = "impact-burst";
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.innerHTML = "<i></i><i></i><i></i><i></i><i></i>";
    els.effects.appendChild(node);
    setTimeout(() => node.remove(), 650);
  }

  function addHitSpark(x, y) {
    const node = document.createElement("div");
    node.className = "hit-spark";
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    els.effects.appendChild(node);
    setTimeout(() => node.remove(), 360);
  }

  function addFloatText(x, y, text, type) {
    const node = document.createElement("div");
    node.className = `float-text ${type}`;
    node.textContent = text;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    els.effects.appendChild(node);
    setTimeout(() => node.remove(), 850);
  }

  function maybeOfferRunUpgrade() {
    if (!battle || !battle.running) return;
    const next = battle.config.upgradeKills.find((kill) => battle.runState.kills >= kill && !battle.runState.triggeredUpgrades.includes(kill));
    if (!next) return;
    battle.runState.triggeredUpgrades.push(next);
    showRunUpgrade();
  }

  function showRunUpgrade() {
    battle.paused = true;
    const choices = pickRunUpgrades();
    els.runUpgradeChoices.innerHTML = choices.map((item) => `
      <button class="run-card ${item.rarity}" data-run-upgrade="${item.id}">
        <i>${item.icon}</i>
        <strong>${item.name}</strong>
        <span>${item.desc}</span>
        <em>${item.rarity === "legend" ? "传说" : item.rarity === "epic" ? "史诗" : "稀有"}</em>
      </button>
    `).join("");
    els.runUpgradeChoices.querySelectorAll("[data-run-upgrade]").forEach((btn) => {
      btn.addEventListener("click", () => selectRunUpgrade(btn.dataset.runUpgrade));
    });
    openModal(els.runUpgradeModal);
  }

  function pickRunUpgrades() {
    const already = new Set(battle.runState.selectedBuffs.map((buff) => buff.id));
    return runUpgradePool
      .filter((item) => item.id === "repair" || !already.has(item.id))
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
  }

  function selectRunUpgrade(id) {
    const upgrade = runUpgradePool.find((item) => item.id === id);
    if (!upgrade || !battle) return;
    upgrade.apply(battle.runState, battle);
    battle.runState.selectedBuffs.push({ id: upgrade.id, icon: upgrade.icon, name: upgrade.name });
    updateBuffTray();
    updateBattleHud();
    closeModal(els.runUpgradeModal);
    battle.paused = false;
    showToast(`${upgrade.name} 已生效`);
  }

  function updateBuffTray() {
    if (!battle) {
      els.buffTray.innerHTML = "";
      return;
    }
    const counts = {};
    battle.runState.selectedBuffs.forEach((buff) => {
      counts[buff.id] = counts[buff.id] || { ...buff, count: 0 };
      counts[buff.id].count += 1;
    });
    els.buffTray.innerHTML = Object.values(counts).map((buff) => `<span title="${buff.name}">${buff.icon}<b>${buff.count > 1 ? `x${buff.count}` : ""}</b></span>`).join("");
  }

  function updatePlayerPosition() {
    if (!battle) return;
    const width = els.battleField.clientWidth || 390;
    battle.playerX = Math.max(48, Math.min(width - 48, battle.playerX));
    els.battleMage.style.left = `${battle.playerX}px`;
  }

  function setPlayerFromClientX(clientX) {
    if (!battle || !battle.running) return;
    const rect = els.battleField.getBoundingClientRect();
    battle.playerX = clientX - rect.left;
    updatePlayerPosition();
  }

  function updateSkillButton(now) {
    if (!battle) return;
    const left = Math.max(0, battle.skillReadyAt - now);
    els.skillButton.classList.toggle("ready", left <= 0);
    els.skillCdText.textContent = left <= 0 ? "点击释放" : `${(left / 1000).toFixed(1)}秒`;
  }

  function updateBattleHud() {
    if (!battle) return;
    els.battleLevelName.textContent = `第${battle.config.id}关`;
    els.wallHp.textContent = `${Math.ceil(battle.wallHp)}/${BASE_WALL_HP}`;
    els.wallHpBar.style.width = `${Math.max(0, battle.wallHp)}%`;
    els.monsterRemain.textContent = battle.total - battle.killed;
    els.battleGold.textContent = save.gold;
  }

  function checkBattleEnd() {
    if (!battle.running) return;
    if (battle.wallHp <= 0) finishBattle(false);
    else if (battle.killed >= battle.total) finishBattle(true);
  }

  function finishBattle(victory) {
    battle.running = false;
    battle.paused = false;
    closeModal(els.runUpgradeModal);
    const current = battle;
    setTimeout(() => {
      els.resultCard.classList.toggle("victory", victory);
      els.resultCard.classList.toggle("failure", !victory);
      els.resultEmblem.textContent = victory ? "★" : "✕";
      if (victory) {
        const firstKey = `firstClear${current.config.id}`;
        const reward = current.config.reward + (save[firstKey] ? 0 : current.config.firstReward) + current.rewardGold;
        save.gold += reward;
        save.highestLevel = Math.max(save.highestLevel, current.config.id);
        save[firstKey] = true;
        persist();
        updateHome();
        els.resultTitle.textContent = "通关成功";
        els.resultDesc.textContent = "恭喜你成功守住城墙";
        els.resultReward.textContent = `● +${reward} 金币`;
        els.resultPower.textContent = `当前战斗力 ${getPower()}`;
        els.resultNext.textContent = "下一关";
        els.resultNext.style.display = current.config.id < 2 ? "block" : "none";
        els.resultNext.dataset.next = String(current.config.id + 1);
      } else {
        els.resultTitle.textContent = "城墙被攻破";
        els.resultDesc.textContent = "怪物突破了防线，升级装备后再来挑战吧";
        els.resultReward.textContent = "挑战失败";
        els.resultPower.textContent = `当前战斗力 ${getPower()}`;
        els.resultNext.textContent = "装备升级";
        els.resultNext.style.display = "block";
        els.resultNext.dataset.next = "upgrade";
      }
      openModal(els.resultModal);
    }, 450);
  }

  function upgrade(type) {
    const key = `${type}Level`;
    const config = upgradeConfig[type];
    const level = save[key];
    if (level >= config.max) return showToast(`${config.label}已经满级`);
    const cost = config.costs[level];
    if (save.gold < cost) {
      els.upgradeMessage.textContent = "金币不足，请先挑战关卡";
      return showToast("金币不足，请先挑战关卡");
    }
    const beforePower = getPower();
    save.gold -= cost;
    save[key] += 1;
    persist();
    updateHome();
    const gain = getPower() - beforePower;
    els.upgradeMessage.textContent = `升级成功 · 战斗力 +${gain}`;
    els.upgradeMessage.classList.remove("success");
    void els.upgradeMessage.offsetWidth;
    els.upgradeMessage.classList.add("success");
    showToast(`升级成功，战斗力 +${gain}`);
  }

  function resetSave() {
    if (!confirm("确定清空存档并重新开始吗？")) return;
    localStorage.removeItem(STORAGE_KEY);
    save = loadSave();
    updateHome();
    showToast("存档已重置");
  }

  function bindEvents() {
    $("startLevel1").addEventListener("click", () => startLevel(1));
    $("openUpgrade").addEventListener("click", () => { updateHome(); openModal(els.upgradeModal); });
    $("navUpgrade").addEventListener("click", () => { updateHome(); openModal(els.upgradeModal); });
    $("openLevels").addEventListener("click", () => { updateHome(); setScreen("levels"); });
    $("levelBack").addEventListener("click", () => { updateHome(); setScreen("home"); });
    $("resetSave").addEventListener("click", resetSave);
    $("backHomeInBattle").addEventListener("click", () => { if (battle) battle.running = false; battle = null; updateBuffTray(); setScreen("home"); updateHome(); });
    els.skillButton.addEventListener("click", castSkill);
    document.querySelectorAll("[data-level]").forEach((btn) => btn.addEventListener("click", () => startLevel(Number(btn.dataset.level))));
    document.querySelectorAll("[data-upgrade]").forEach((btn) => btn.addEventListener("click", () => upgrade(btn.dataset.upgrade)));
    document.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", () => closeModal($(btn.dataset.close))));
    els.resultHome.addEventListener("click", () => { closeModal(els.resultModal); battle = null; updateBuffTray(); setScreen("home"); updateHome(); });
    els.resultNext.addEventListener("click", () => {
      const next = els.resultNext.dataset.next;
      closeModal(els.resultModal);
      if (next === "upgrade") { battle = null; updateBuffTray(); setScreen("home"); updateHome(); openModal(els.upgradeModal); }
      else startLevel(Number(next));
    });

    els.battleField.addEventListener("touchstart", (event) => {
      if (!battle) return;
      battle.dragging = true;
      setPlayerFromClientX(event.touches[0].clientX);
    }, { passive: true });
    els.battleField.addEventListener("touchmove", (event) => {
      if (!battle?.dragging) return;
      setPlayerFromClientX(event.touches[0].clientX);
    }, { passive: true });
    els.battleField.addEventListener("touchend", () => { if (battle) battle.dragging = false; });
    els.battleField.addEventListener("mousedown", (event) => {
      if (!battle) return;
      battle.dragging = true;
      setPlayerFromClientX(event.clientX);
    });
    window.addEventListener("mousemove", (event) => {
      if (!battle?.dragging) return;
      setPlayerFromClientX(event.clientX);
    });
    window.addEventListener("mouseup", () => { if (battle) battle.dragging = false; });
    window.addEventListener("keydown", (event) => {
      if (!battle || !battle.running) return;
      if (event.key === "ArrowLeft") {
        battle.playerX -= 24;
        updatePlayerPosition();
      }
      if (event.key === "ArrowRight") {
        battle.playerX += 24;
        updatePlayerPosition();
      }
    });
  }

  bindEvents();
  updateHome();
})();
