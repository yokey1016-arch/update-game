(function () {
  "use strict";

  const STORAGE_KEY = "noCooldownMvpSave";
  const BASE_WALL_HP = 100;

  const upgradeConfig = {
    weapon: {
      label: "武器",
      max: 4,
      costs: [0, 50, 100, 180],
      power: 80
    },
    speed: {
      label: "攻速",
      max: 3,
      costs: [0, 60, 120],
      power: 60
    },
    cooldown: {
      label: "冷却",
      max: 3,
      costs: [0, 70, 140],
      power: 70
    }
  };

  const skillConfig = {
    rain: {
      name: "火雨术",
      damage: 34,
      cooldownByLevel: [0, 8, 6.5, 5]
    }
  };

  const levelConfigs = {
    1: {
      id: 1,
      name: "新手怪潮",
      reward: 80,
      firstReward: 50,
      spawnGap: 760,
      monsters: [
        { type: "slime", count: 10, hp: 34, speed: 30, wallDamage: 4, coin: 4 }
      ]
    },
    2: {
      id: 2,
      name: "高速突袭",
      reward: 120,
      firstReward: 80,
      spawnGap: 560,
      monsters: [
        { type: "slime", count: 12, hp: 44, speed: 42, wallDamage: 5, coin: 5 },
        { type: "fast", count: 6, hp: 30, speed: 68, wallDamage: 6, coin: 6 }
      ]
    }
  };

  const defaultSave = {
    gold: 0,
    highestLevel: 0,
    weaponLevel: 1,
    speedLevel: 1,
    cooldownLevel: 1,
    firstClear1: false,
    firstClear2: false
  };

  let save = loadSave();
  let battle = null;
  let lastFrame = 0;
  let toastTimer = 0;

  const $ = (id) => document.getElementById(id);
  const els = {
    homeScreen: $("homeScreen"),
    battleScreen: $("battleScreen"),
    homePower: $("homePower"),
    homeGold: $("homeGold"),
    homeWeapon: $("homeWeapon"),
    homeCooldown: $("homeCooldown"),
    battleLevelName: $("battleLevelName"),
    wallHp: $("wallHp"),
    wallHpBar: $("wallHpBar"),
    monsterRemain: $("monsterRemain"),
    battleGold: $("battleGold"),
    battleField: $("battleField"),
    entities: $("entities"),
    effects: $("effects"),
    screenShake: $("screenShake"),
    skillButton: $("skillButton"),
    skillCdText: $("skillCdText"),
    upgradeModal: $("upgradeModal"),
    resultModal: $("resultModal"),
    resultTitle: $("resultTitle"),
    resultDesc: $("resultDesc"),
    resultReward: $("resultReward"),
    resultHome: $("resultHome"),
    resultNext: $("resultNext"),
    upgradeMessage: $("upgradeMessage"),
    weaponLevelText: $("weaponLevelText"),
    speedLevelText: $("speedLevelText"),
    cooldownLevelText: $("cooldownLevelText"),
    toast: $("toast")
  };

  function loadSave() {
    try {
      return { ...defaultSave, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
    } catch (error) {
      return { ...defaultSave };
    }
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  }

  function getPower() {
    return 100 + save.weaponLevel * 80 + save.speedLevel * 60 + save.cooldownLevel * 70;
  }

  function getAttackDamage() {
    return 12 + (save.weaponLevel - 1) * 9;
  }

  function getAttackInterval() {
    return Math.max(360, 700 - (save.speedLevel - 1) * 170);
  }

  function getCooldown() {
    return skillConfig.rain.cooldownByLevel[save.cooldownLevel];
  }

  function setScreen(name) {
    els.homeScreen.classList.toggle("active", name === "home");
    els.battleScreen.classList.toggle("active", name === "battle");
  }

  function updateHome() {
    els.homePower.textContent = getPower();
    els.homeGold.textContent = save.gold;
    els.homeWeapon.textContent = `Lv.${save.weaponLevel}`;
    els.homeCooldown.textContent = `${getCooldown()}秒`;
    els.weaponLevelText.textContent = `Lv.${save.weaponLevel}`;
    els.speedLevelText.textContent = `Lv.${save.speedLevel}`;
    els.cooldownLevelText.textContent = `Lv.${save.cooldownLevel}`;
    els.upgradeMessage.textContent = `当前金币：${save.gold}`;

    document.querySelectorAll("[data-upgrade]").forEach((btn) => {
      const type = btn.dataset.upgrade;
      const level = save[`${type}Level`];
      const config = upgradeConfig[type];
      if (level >= config.max) {
        btn.textContent = "满级";
        btn.disabled = true;
      } else {
        btn.textContent = `${config.costs[level]} 金币`;
        btn.disabled = false;
      }
    });
  }

  function showToast(text) {
    clearTimeout(toastTimer);
    els.toast.textContent = text;
    els.toast.classList.remove("hidden");
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 1700);
  }

  function openModal(modal) {
    modal.classList.remove("hidden");
  }

  function closeModal(modal) {
    modal.classList.add("hidden");
  }

  function buildMonsterQueue(config) {
    const queue = [];
    config.monsters.forEach((group) => {
      for (let i = 0; i < group.count; i += 1) {
        queue.push({ ...group });
      }
    });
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
      config,
      running: true,
      wallHp: BASE_WALL_HP,
      monsters: [],
      bullets: [],
      queue: buildMonsterQueue(config),
      spawned: 0,
      killed: 0,
      total: config.monsters.reduce((sum, item) => sum + item.count, 0),
      nextSpawn: 0,
      nextAttack: 0,
      skillReadyAt: 0,
      lastTime: performance.now(),
      rewardGold: 0
    };

    lastFrame = performance.now();
    updateBattleHud();
    requestAnimationFrame(loop);
  }

  function spawnMonster(now) {
    if (!battle.queue.length) return;
    const field = els.battleField.getBoundingClientRect();
    const template = battle.queue.shift();
    const node = document.createElement("div");
    node.className = `monster ${template.type === "fast" ? "fast" : ""}`;
    node.innerHTML = "<span class=\"monster-hp\"><i></i></span>";
    els.entities.appendChild(node);

    battle.monsters.push({
      id: Math.random().toString(36).slice(2),
      node,
      hpBar: node.querySelector("i"),
      type: template.type,
      hp: template.hp,
      maxHp: template.hp,
      speed: template.speed,
      wallDamage: template.wallDamage,
      coin: template.coin,
      x: field.width + 34,
      y: 118 + Math.random() * (field.height - 210),
      attackTimer: now + 600,
      alive: true
    });
    battle.spawned += 1;
  }

  function loop(now) {
    if (!battle || !battle.running) return;
    const dt = Math.min(0.04, (now - lastFrame) / 1000);
    lastFrame = now;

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
    const wallX = 76;
    battle.monsters.forEach((monster) => {
      if (!monster.alive) return;
      if (monster.x > wallX) {
        monster.x -= monster.speed * dt;
      } else if (now >= monster.attackTimer) {
        battle.wallHp = Math.max(0, battle.wallHp - monster.wallDamage);
        monster.attackTimer = now + 850;
        addFloatText(monster.x + 8, monster.y - 18, `-${monster.wallDamage}`, "skill");
      }
      monster.node.style.left = `${monster.x}px`;
      monster.node.style.top = `${monster.y}px`;
    });
  }

  function autoAttack(now) {
    if (now < battle.nextAttack) return;
    const target = battle.monsters
      .filter((monster) => monster.alive)
      .sort((a, b) => a.x - b.x)[0];
    if (!target) return;

    const field = els.battleField.getBoundingClientRect();
    const node = document.createElement("div");
    node.className = `bullet ${save.weaponLevel >= 3 ? "big" : ""}`;
    els.entities.appendChild(node);
    battle.bullets.push({
      node,
      x: 78,
      y: field.height * 0.48,
      target,
      speed: 520,
      damage: getAttackDamage()
    });
    battle.nextAttack = now + getAttackInterval();
  }

  function updateBullets(dt) {
    battle.bullets = battle.bullets.filter((bullet) => {
      if (!bullet.target.alive) {
        bullet.node.remove();
        return false;
      }
      const dx = bullet.target.x - bullet.x;
      const dy = bullet.target.y - bullet.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 16) {
        damageMonster(bullet.target, bullet.damage, "hit");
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

  function damageMonster(monster, damage, type) {
    if (!monster.alive) return;
    monster.hp -= damage;
    monster.hpBar.style.width = `${Math.max(0, monster.hp / monster.maxHp * 100)}%`;
    addFloatText(monster.x, monster.y - 26, `-${damage}`, type);
    if (monster.hp <= 0) killMonster(monster);
  }

  function killMonster(monster) {
    if (!monster.alive) return;
    monster.alive = false;
    battle.killed += 1;
    battle.rewardGold += monster.coin;
    addFloatText(monster.x, monster.y - 8, `+${monster.coin}`, "coin");
    monster.node.style.transition = "transform .22s ease, opacity .22s ease";
    monster.node.style.transform = "translate(-50%, -50%) scale(1.5)";
    monster.node.style.opacity = "0";
    setTimeout(() => monster.node.remove(), 240);
  }

  function castSkill() {
    if (!battle || !battle.running) return;
    const now = performance.now();
    if (now < battle.skillReadyAt) return;

    battle.skillReadyAt = now + getCooldown() * 1000;
    els.screenShake.classList.add("shaking");
    setTimeout(() => els.screenShake.classList.remove("shaking"), 360);

    const field = els.battleField.getBoundingClientRect();
    for (let i = 0; i < 9; i += 1) {
      setTimeout(() => addFireball(120 + Math.random() * (field.width - 145), 70 + Math.random() * (field.height - 160)), i * 35);
    }

    battle.monsters.filter((monster) => monster.alive).forEach((monster) => {
      damageMonster(monster, skillConfig.rain.damage + (save.weaponLevel - 1) * 4, "skill");
    });
    updateSkillButton(now);
  }

  function addFireball(x, y) {
    const node = document.createElement("div");
    node.className = "fireball";
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    els.effects.appendChild(node);
    setTimeout(() => node.remove(), 560);
  }

  function addFloatText(x, y, text, type) {
    const node = document.createElement("div");
    node.className = `float-text ${type}`;
    node.textContent = text;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    els.effects.appendChild(node);
    setTimeout(() => node.remove(), 820);
  }

  function updateSkillButton(now) {
    if (!battle) return;
    const left = Math.max(0, battle.skillReadyAt - now);
    if (left <= 0) {
      els.skillButton.classList.add("ready");
      els.skillCdText.textContent = "就绪";
    } else {
      els.skillButton.classList.remove("ready");
      els.skillCdText.textContent = `${(left / 1000).toFixed(1)}秒`;
    }
  }

  function updateBattleHud() {
    if (!battle) return;
    els.battleLevelName.textContent = `第 ${battle.config.id} 关`;
    els.wallHp.textContent = `${Math.ceil(battle.wallHp)}/${BASE_WALL_HP}`;
    els.wallHpBar.style.width = `${Math.max(0, battle.wallHp / BASE_WALL_HP * 100)}%`;
    els.monsterRemain.textContent = battle.total - battle.killed;
    els.battleGold.textContent = save.gold;
  }

  function checkBattleEnd() {
    if (!battle.running) return;
    if (battle.wallHp <= 0) {
      finishBattle(false);
      return;
    }
    if (battle.killed >= battle.total) {
      finishBattle(true);
    }
  }

  function finishBattle(victory) {
    battle.running = false;
    const current = battle;
    setTimeout(() => {
      if (victory) {
        const firstKey = `firstClear${current.config.id}`;
        const firstBonus = save[firstKey] ? 0 : current.config.firstReward;
        const reward = current.config.reward + firstBonus + current.rewardGold;
        save.gold += reward;
        save.highestLevel = Math.max(save.highestLevel, current.config.id);
        save[firstKey] = true;
        persist();
        updateHome();
        els.resultTitle.textContent = "通关成功";
        els.resultDesc.textContent = `战斗力 ${getPower()}，怪潮已经被打穿`;
        els.resultReward.textContent = `+${reward} 金币`;
        els.resultNext.style.display = current.config.id < 2 ? "block" : "none";
        els.resultNext.dataset.next = String(current.config.id + 1);
      } else {
        els.resultTitle.textContent = "城墙被攻破";
        els.resultDesc.textContent = "升级装备后再来，下一波会更爽。";
        els.resultReward.textContent = "本次未通关";
        els.resultNext.style.display = "block";
        els.resultNext.textContent = "装备升级";
        els.resultNext.dataset.next = "upgrade";
      }
      openModal(els.resultModal);
    }, 450);
  }

  function upgrade(type) {
    const levelKey = `${type}Level`;
    const config = upgradeConfig[type];
    const level = save[levelKey];
    if (level >= config.max) {
      showToast(`${config.label}已经满级`);
      return;
    }
    const cost = config.costs[level];
    if (save.gold < cost) {
      showToast("金币不足，请先挑战关卡");
      els.upgradeMessage.textContent = "金币不足，请先挑战关卡";
      return;
    }

    const beforePower = getPower();
    save.gold -= cost;
    save[levelKey] += 1;
    persist();
    updateHome();
    const addPower = getPower() - beforePower;
    els.homePower.classList.remove("power-pop");
    void els.homePower.offsetWidth;
    els.homePower.classList.add("power-pop");
    els.upgradeMessage.textContent = `升级成功，战斗力 +${addPower}`;
    showToast(`升级成功，战斗力 +${addPower}`);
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
    $("openUpgrade").addEventListener("click", () => {
      updateHome();
      openModal(els.upgradeModal);
    });
    $("resetSave").addEventListener("click", resetSave);
    $("backHomeInBattle").addEventListener("click", () => {
      if (battle) battle.running = false;
      closeModal(els.resultModal);
      setScreen("home");
      updateHome();
    });
    els.skillButton.addEventListener("click", castSkill);
    els.skillButton.addEventListener("touchstart", (event) => {
      event.preventDefault();
      castSkill();
    }, { passive: false });

    document.querySelectorAll(".level-card").forEach((btn) => {
      btn.addEventListener("click", () => startLevel(Number(btn.dataset.level)));
    });
    document.querySelectorAll("[data-upgrade]").forEach((btn) => {
      btn.addEventListener("click", () => upgrade(btn.dataset.upgrade));
    });
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal($(btn.dataset.close)));
    });

    els.resultHome.addEventListener("click", () => {
      closeModal(els.resultModal);
      setScreen("home");
      updateHome();
    });
    els.resultNext.addEventListener("click", () => {
      const next = els.resultNext.dataset.next;
      els.resultNext.textContent = "挑战下一关";
      closeModal(els.resultModal);
      if (next === "upgrade") {
        setScreen("home");
        updateHome();
        openModal(els.upgradeModal);
      } else {
        startLevel(Number(next));
      }
    });
  }

  bindEvents();
  updateHome();
})();
