const defaultCategories = [
  "Makanan & Minuman",
  "Transportasi",
  "Belanja",
  "Tagihan",
  "Hiburan",
  "Kesehatan",
  "Lainnya",
];
const defaultIncomeCategories = ["Pemasukan", "Bonus", "Freelance"];
let cats = [...defaultCategories];
const base = {
  income: 0,
  budget: 0,
  dailyBudget: 0,
  transactions: [
    {
      id: "a",
      name: "Gaji bulanan",
      category: "Pemasukan",
      amount: 8000000,
      date: "2026-10-01",
      income: true,
      monthlyIncome: true,
    },
    {
      id: "b",
      name: "Belanja bulanan",
      category: "Belanja",
      amount: 850000,
      date: "2026-10-03",
    },
    {
      id: "c",
      name: "Transportasi",
      category: "Transportasi",
      amount: 320000,
      date: "2026-10-05",
    },
    {
      id: "d",
      name: "Kopi & makan siang",
      category: "Makanan & Minuman",
      amount: 185000,
      date: "2026-10-08",
    },
  ],
  goals: [{ id: "g1", name: "Dana darurat", target: 12000000, saved: 4500000 }],
  categoryBudgets: {},
  monthSettings: {
    "2026-10": {
      income: 8000000,
      budget: 5000000,
      baseBudget: 5000000,
      dailyBudget: 150000,
      categoryBudgets: { "Makanan & Minuman": 1500000, Transportasi: 500000 },
      autoBudget: false,
      rolloverBudget: false,
      rolloverAdded: false,
    },
  },
  recurring: [],
  categories: [...defaultCategories],
  profile: { name: "Farhan", currency: "IDR", onboarded: false },
};
function isoDateLocal(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function currentMonthKey() {
  return isoDateLocal().slice(0, 7);
}
function previousMonthKey(month) {
  const d = new Date(`${month}-01T00:00:00`);
  d.setMonth(d.getMonth() - 1);
  return isoDateLocal(d).slice(0, 7);
}
function createEmptyAccountData(user = null) {
  const defaultName = user?.email ? user.email.split("@")[0] : "Pengguna";
  return {
    income: 0,
    budget: 0,
    dailyBudget: 0,
    transactions: [],
    goals: [],
    categoryBudgets: {},
    monthSettings: {},
    budgetTemplate: null,
    recurring: [],
    categories: [...defaultCategories, ...defaultIncomeCategories],
    profile: { name: defaultName, currency: "IDR", onboarded: false },
  };
}
let supabaseClient = null;
let currentUser = null;
function storageKey() {
  return currentUser?.id ? `ruangDanaPro:${currentUser.id}` : "ruangDanaPro";
}
const hasSupabaseConfig = () => {
  const config = window.SUPABASE_CONFIG;
  return Boolean(config && !config.url.includes("PASTE_") && !config.anonKey.includes("PASTE_"));
};
let data = hasSupabaseConfig()
  ? createEmptyAccountData()
  : JSON.parse(localStorage.getItem("ruangDanaPro")) || structuredClone(base);
let authMode = "login";
let chartVisibility = { income: true, expense: true };
let chartPeriodMode = "month";
let chartCustomMonthValue = currentMonthKey();
let selectedMonth = currentMonthKey();
let reportMonth = selectedMonth;
let calendarMonth = selectedMonth;
let activeQuickFilter = "all";
let autoBudgetSaveQueued = false;
function normalizeData() {
  if (typeof data.dailyBudget !== "number") data.dailyBudget = 0;
  data.transactions ||= [];
  data.goals ||= [];
  data.recurring ||= [];
  data.profile ||= { name: "", currency: "IDR", onboarded: false };
  if (!data.profile.name) {
    data.profile.name = currentUser?.email ? currentUser.email.split("@")[0] : "Pengguna";
  }
  data.profile.currency ||= "IDR";
  data.profile.onboarded = Boolean(data.profile.onboarded);
  const legacyCategories = [...(data.categories || defaultCategories), ...data.transactions.map((x) => x.category), ...defaultIncomeCategories];
  data.categories = legacyCategories.map((category) => typeof category === "string" ? { name: category, type: defaultIncomeCategories.includes(category) ? "income" : "expense", icon: category === "Pemasukan" ? "↓" : "•", color: "#1f9288" } : category)
    .filter((category, index, list) => category?.name && list.findIndex((item) => item.name.toLowerCase() === category.name.toLowerCase()) === index);
  data.transactions.forEach((transaction) => { if (transaction.note === undefined) transaction.note = ""; });
  if (!data.transactions.some((x) => x.monthlyIncome)) {
    const monthlyTransaction = data.transactions.find((x) => x.name === "Gaji bulanan" && x.income);
    if (monthlyTransaction) monthlyTransaction.monthlyIncome = true;
  }
  data.monthSettings ||= {};
  // Migrasi satu kali pengaturan legacy tingkat atas ke bulan asalnya agar bulan baru tidak mewarisi angka demo/lama.
  const hasLegacyTopLevel =
    Number(data.income) > 0 ||
    Number(data.budget) > 0 ||
    Number(data.dailyBudget) > 0 ||
    Object.keys(data.categoryBudgets || {}).length > 0;
  if (!Object.keys(data.monthSettings).length && hasLegacyTopLevel) {
    const monthlyTx = data.transactions.find((t) => t.monthlyIncome && t.date);
    const txMonths = data.transactions.map((t) => t.date?.slice(0, 7)).filter(Boolean).sort();
    const targetLegacyMonth = monthlyTx?.date?.slice(0, 7) || txMonths[0] || currentMonthKey();
    const hasOwnIncomeTx = data.transactions.some((t) => t.income && !t.monthlyIncome);
    const migratedIncome = monthlyTx || !hasOwnIncomeTx ? Number(data.income) || 0 : 0;
    data.monthSettings[targetLegacyMonth] = {
      income: migratedIncome,
      budget: Number(data.budget) || 0,
      baseBudget: Number(data.budget) || 0,
      dailyBudget: Number(data.dailyBudget) || 0,
      categoryBudgets: structuredClone(data.categoryBudgets || {}),
      autoBudget: false,
      rolloverBudget: false,
      rolloverAdded: false,
    };
    data.income = 0;
    data.budget = 0;
    data.dailyBudget = 0;
    data.categoryBudgets = {};
  }
  Object.values(data.monthSettings).forEach((settings) => {
    if (!settings) return;
    if (typeof settings.baseBudget !== "number") settings.baseBudget = Number(settings.budget) || 0;
    settings.categoryBudgets ||= {};
  });
  data.budgetTemplate ||= null;
  data.goals.forEach((goal) => {
    goal.deposits ||= [];
    goal.priority ||= "medium";
    goal.autoDeposit ||= 0;
    goal.autoDepositConfirm = Boolean(goal.autoDepositConfirm);
    goal.autoDepositLastMonth ||= "";
  });
  data.recurring.forEach((item) => {
    item.frequency ||= "monthly";
    item.type ||= "expense";
    item.confirm = Boolean(item.confirm);
    item.endDate ||= "";
    item.lastGenerated ||= "";
  });
  cats = data.categories.filter((category) => category.type === "expense").map((category) => category.name);
}
const monthLabel = (month) => new Date(`${month}-01T00:00:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
const monthTransactions = (month = selectedMonth) => data.transactions.filter((transaction) => transaction.date?.slice(0, 7) === month);
function getMonthIncome(month = selectedMonth) {
  const settings = data.monthSettings?.[month];
  const baseIncome = settings ? Number(settings.income) || 0 : 0;
  const txIncome = sum(monthTransactions(month).filter((transaction) => transaction.income && !transaction.monthlyIncome));
  return baseIncome + txIncome;
}
function getMonthExpense(month = selectedMonth) {
  return sum(monthTransactions(month).filter((transaction) => !transaction.income));
}
function getMonthNet(month = selectedMonth) {
  return getMonthIncome(month) - getMonthExpense(month);
}
function getCarryOverBalance(targetMonth = selectedMonth) {
  const months = new Set();
  Object.keys(data.monthSettings || {}).forEach((month) => {
    if (month && month < targetMonth) months.add(month);
  });
  (data.transactions || []).forEach((transaction) => {
    const month = transaction.date?.slice(0, 7);
    if (month && month < targetMonth) months.add(month);
  });
  let total = 0;
  months.forEach((month) => {
    total += getMonthNet(month);
  });
  return total;
}
function getLatestSettingsBefore(month) {
  const earlier = Object.keys(data.monthSettings || {}).filter((key) => key && key < month).sort();
  if (!earlier.length) return null;
  const key = earlier[earlier.length - 1];
  return { key, settings: data.monthSettings[key] };
}
function ensureAutomaticMonthBudget(month = selectedMonth) {
  if (data.monthSettings[month]) return;
  if (month > currentMonthKey()) return;
  const prevKey = previousMonthKey(month);
  const directPrev = data.monthSettings[prevKey];
  const latestPrev = directPrev ? { key: prevKey, settings: directPrev } : getLatestSettingsBefore(month);
  const prevSettings = latestPrev?.settings || null;
  const template = data.budgetTemplate;
  const source = prevSettings?.autoBudget
    ? prevSettings
    : template?.autoBudget
      ? { ...template, categoryBudgets: structuredClone(template.categoryBudgets || {}) }
      : null;
  if (!source) return;
  const newSettings = structuredClone(source);
  const baseBudget = typeof source.baseBudget === "number" ? source.baseBudget : Number(source.budget) || 0;
  newSettings.baseBudget = baseBudget;
  newSettings.budget = baseBudget;
  newSettings.rolloverAdded = false;
  if (newSettings.rolloverBudget && prevSettings && latestPrev && !newSettings.rolloverAdded) {
    const prevUsed = getMonthExpense(latestPrev.key);
    const prevRemaining = Math.max(0, (prevSettings.budget || 0) - prevUsed);
    if (prevRemaining > 0) {
      newSettings.budget = baseBudget + prevRemaining;
      newSettings.rolloverAdded = true;
      toast(`Rollover sisa anggaran ${money(prevRemaining)} ditambahkan ke ${monthLabel(month)}.`);
    }
  }
  data.monthSettings[month] = newSettings;
  if (!autoBudgetSaveQueued) {
    autoBudgetSaveQueued = true;
    queueMicrotask(() => {
      autoBudgetSaveQueued = false;
      save();
    });
  }
}
const defaultMonthSettings = () => ({ income: 0, budget: 0, baseBudget: 0, dailyBudget: 0, categoryBudgets: {}, autoBudget: false, rolloverBudget: false, rolloverAdded: false });
const getMonthSettings = (month = selectedMonth) => data.monthSettings[month] || defaultMonthSettings();
const daysInMonth = (month = selectedMonth) => new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate();
const daysRemaining = (month = selectedMonth) => month === currentMonthKey() ? Math.max(1, daysInMonth(month) - new Date().getDate() + 1) : daysInMonth(month);
normalizeData();
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  money = (n) => {
    const value = Number(n) || 0;
    return (value < 0 ? "-Rp" : "Rp") + new Intl.NumberFormat("id-ID").format(Math.abs(value));
  },
  compactMoney = (n) => {
    const value = Number(n) || 0;
    if (!value) return "Rp0";
    const sign = value < 0 ? "-" : "";
    const abs = Math.abs(value);
    if (abs >= 1000000) {
      const val = (abs / 1000000).toFixed(1).replace(".0", "").replace(".", ",");
      return `${sign}${val}jt`;
    }
    if (abs >= 1000) {
      const val = (abs / 1000).toFixed(0);
      return `${sign}${val}rb`;
    }
    return `${sign}Rp${abs}`;
  },
  number = (v) => Number(String(v).replace(/\D/g, "")) || 0,
  save = async () => {
    normalizeData();
    localStorage.setItem(storageKey(), JSON.stringify(data));
    render();
    if (supabaseClient && currentUser) {
      setSyncStatus("saving", "Menyimpan perubahan ke cloud…");
      const { error } = await supabaseClient.from("user_data").upsert({
        user_id: currentUser.id,
        data,
        updated_at: new Date().toISOString(),
      });
      if (error) { setSyncStatus("error", "Perubahan tersimpan lokal, tetapi gagal dikirim ke cloud."); toast("Data lokal tersimpan, tetapi sinkronisasi gagal."); }
      else setSyncStatus("synced", `Terakhir tersinkron ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`);
    }
  };
const icon = (name) => {
  return data.categories?.find((category) => category.name === name)?.icon || "•";
};
const categoryColor = (name) => data.categories?.find((category) => category.name === name)?.color || "#1f9288";
const date = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function exp() {
  return data.transactions.filter((x) => !x.income);
}
function inc() {
  return data.transactions.filter((x) => !!x.income);
}
const sum = (a) => a.reduce((s, x) => s + (typeof x === "number" ? x : Number(x?.amount) || 0), 0);
function toast(t) {
  $("#toast").textContent = t;
  $("#toast").classList.add("show");
  setTimeout(() => $("#toast").classList.remove("show"), 3200);
}
function options(id, type = "expense") {
  const categories = data.categories.filter((category) => category.type === type).map((category) => category.name);
  $(id).innerHTML = categories.map((name) => `<option>${name}</option>`).join("");
}
function refreshCategoryInputs() {
  const expenseType = $("#expenseForm").type.value;
  options("#expenseCategory", expenseType);
  options("#budgetCategory", "expense");
  options("#recurringCategory", "expense");
  $("#filterCategory").innerHTML = '<option value="">Semua kategori</option>' + data.categories.map((category) => `<option>${category.name}</option>`).join("");
}
function render() {
  ensureAutomaticMonthBudget(selectedMonth);
  const settings = getMonthSettings();
  const transactions = monthTransactions();
  const expenses = transactions.filter((transaction) => !transaction.income);
  const used = sum(expenses);
  const totalIncome = getMonthIncome(selectedMonth);
  const carryOver = getCarryOverBalance(selectedMonth);
  const monthNet = totalIncome - used;
  const totalBalance = carryOver + monthNet;
  const availableFunds = Math.max(0, carryOver) + totalIncome;
  const bp = settings.budget ? Math.min(100, (used / settings.budget) * 100) : 0;
  const balancePct = availableFunds ? Math.max(0, Math.min(100, (totalBalance / availableFunds) * 100)) : 0;
  const monthlySavingPct = totalIncome ? Math.max(0, Math.min(100, (monthNet / totalIncome) * 100)) : 0;
  const prevMonthKey = previousMonthKey(selectedMonth);
  const previousUsed = getMonthExpense(prevMonthKey);
  const change = previousUsed ? Math.round(((used - previousUsed) / previousUsed) * 100) : 0;
  const todayKey = isoDateLocal();
  const isCurrentMonth = selectedMonth === todayKey.slice(0, 7);
  const daysLeft = daysRemaining(selectedMonth);
  const remainingBudget = Math.max(0, settings.budget - used);
  const safePerDay = Math.floor(remainingBudget / daysLeft);
  const todayUsed = isCurrentMonth ? sum(expenses.filter((transaction) => transaction.date === todayKey)) : 0;
  const dailyPct = settings.dailyBudget ? Math.min(100, (todayUsed / settings.dailyBudget) * 100) : 0;

  $("#summaryTitle").textContent = `Ringkasan ${monthLabel(selectedMonth)}`;
  const profileName = data.profile?.name || (currentUser?.email ? currentUser.email.split("@")[0] : "Pengguna");
  if ($("#profileName")) $("#profileName").textContent = profileName;
  if ($("#profileAvatar")) $("#profileAvatar").textContent = profileName.slice(0, 2).toUpperCase();
  if ($("#settingProfileName") && document.activeElement !== $("#settingProfileName")) {
    $("#settingProfileName").value = profileName;
  }
  if ($("#dashboard").classList.contains("active-page")) {
    $("#pageTitle").textContent = `Selamat datang, ${profileName} 👋`;
  }
  $("#balance").textContent = money(totalBalance);
  if ($("#balancePeriod")) {
    $("#balancePeriod").textContent = carryOver !== 0
      ? `Termasuk sisa sebelumnya ${money(carryOver)} · Arus kas ${monthLabel(selectedMonth)}: ${monthNet >= 0 ? "+" : ""}${money(monthNet)}`
      : `Periode ${monthLabel(selectedMonth)} (pemasukan - pengeluaran)`;
  }
  if ($("#carryOverTotal")) $("#carryOverTotal").textContent = money(carryOver);
  $("#incomeTotal").textContent = money(totalIncome);
  $("#expenseTotal").textContent = money(used);
  $("#savingsRate").textContent = `${Math.round(balancePct)}% tersisa`;

  // Safe daily spend card
  if ($("#safeDailySpend")) {
    $("#safeDailySpend").textContent = money(safePerDay);
    $("#safeDailySpendHint").textContent = !settings.budget
      ? "Belum ada anggaran bulanan"
      : isCurrentMonth
      ? `Sisa ${money(remainingBudget)} dibagi ${daysLeft} hari tersisa`
      : `Rata-rata aman untuk ${monthLabel(selectedMonth)}`;
    $("#daysRemainingBadge").textContent = `${daysLeft} hari lagi`;

    let safeStatusText = "✓ Pengeluaran hari ini masih aman";
    let safeState = "safe";
    if (!settings.budget) {
      safeStatusText = "Atur batas bulanan untuk melihat jatah aman";
      safeState = "safe";
    } else if (isCurrentMonth && todayUsed > safePerDay) {
      safeStatusText = `⚠️ Terpakai ${money(todayUsed)} (melewati jatah ${money(safePerDay)})`;
      safeState = "danger";
    } else if (isCurrentMonth && todayUsed > safePerDay * 0.75) {
      safeStatusText = `⚠️ Terpakai ${money(todayUsed)} (mendekati jatah ${money(safePerDay)})`;
      safeState = "warning";
    } else if (isCurrentMonth) {
      safeStatusText = `✓ Terpakai ${money(todayUsed)} dari jatah ${money(safePerDay)}`;
      safeState = "safe";
    } else {
      safeStatusText = `Bulan riwayat (${monthLabel(selectedMonth)})`;
      safeState = "safe";
    }
    $("#safeDailySpendStatus").textContent = safeStatusText;
    const safePct = safePerDay ? Math.min(100, Math.round((todayUsed / safePerDay) * 100)) : 0;
    $("#safeSpendBar").style.width = safePct + "%";
    $("#safeSpendBar").dataset.state = safeState;
  }

  // Monthly budget card
  $("#budgetLimit").textContent = money(settings.budget);
  $("#budgetRemaining").textContent = `Sisa ${money(remainingBudget)} yang bisa dipakai`;
  $("#savingTotal").textContent = money(monthNet);
  if ($("#savingHint")) {
    $("#savingHint").textContent = totalIncome
      ? `Dari pemasukan ${monthLabel(selectedMonth)}`
      : carryOver > 0
      ? "Belum ada pemasukan baru bulan ini"
      : "Dari pemasukan bulan ini";
  }
  $("#budgetProgressText").textContent = settings.budget
    ? `${money(used)} terpakai · ${daysLeft} hari tersisa`
    : "Belum ada anggaran";
  $("#budgetPct").textContent = Math.round(bp) + "%";
  $("#savingPct").textContent = Math.round(monthlySavingPct) + "%";
  $("#budgetBar").style.width = bp + "%";
  $("#savingBar").style.width = monthlySavingPct + "%";

  // Daily budget card
  $("#dailyBudgetLimit").textContent = money(settings.dailyBudget);
  $("#dailyBudgetRemaining").textContent = `Sisa ${money(Math.max(0, settings.dailyBudget - todayUsed))} yang bisa dipakai`;
  $("#dailyProgressText").textContent = !isCurrentMonth
    ? "Batas harian hanya untuk bulan berjalan"
    : settings.dailyBudget
    ? `${money(todayUsed)} terpakai hari ini`
    : "Belum ada batas harian";
  $("#dailyPct").textContent = Math.round(dailyPct) + "%";
  $("#dailyBar").style.width = dailyPct + "%";

  // Budget states
  const budgetState = bp >= 100 ? "danger" : bp >= 90 ? "critical" : bp >= 75 ? "warning" : bp >= 50 ? "watch" : "safe";
  const dailyState = dailyPct >= 100 ? "danger" : dailyPct >= 90 ? "critical" : dailyPct >= 75 ? "warning" : dailyPct >= 50 ? "watch" : "safe";
  const budgetStatusLabels = { safe: "✓ Aman", watch: "! Perhatikan", warning: "⚠ Mendekati batas", critical: "⚠ Hampir habis", danger: "× Melebihi batas" };
  $("#budgetBar").dataset.state = budgetState;
  $("#dailyBar").dataset.state = dailyState;
  if ($("#budgetBarLarge")) {
    $("#budgetLarge").textContent = money(settings.budget);
    $("#budgetExplanation").textContent = settings.budget
      ? `${money(used)} terpakai. Sisa ${money(remainingBudget)}; rata-rata aman ${money(safePerDay)}/hari untuk ${daysLeft} hari.`
      : "Belum ada anggaran yang ditetapkan.";
    $("#budgetBarLarge").style.width = bp + "%";
    $("#budgetBarLarge").dataset.state = budgetState;
  }
  if ($("#budgetStatusLine")) {
    $("#budgetStatusLine").innerHTML = `<span class="budget-status-badge ${budgetState}">${budgetStatusLabels[budgetState]}</span><span id="budgetStatusText">Terpakai ${Math.round(bp)}% dari batas bulanan</span>`;
  }
  if ($("#budgetPreferenceSummary")) {
    $("#budgetPreferenceSummary").innerHTML = `<span>${settings.autoBudget ? "✓ Otomatis setiap bulan" : "○ Anggaran manual"}</span><span>${settings.rolloverBudget ? "✓ Rollover aktif" : "○ Rollover tidak aktif"}</span>${data.budgetTemplate ? `<span>☆ Template: ${data.budgetTemplate.name || "Anggaran utama"}</span>` : ""}`;
  }

  // Analytics chips & prioritized alerts
  const daysElapsed = isCurrentMonth ? Math.max(1, new Date().getDate()) : daysInMonth(selectedMonth);
  const avgDailyExpense = Math.round(used / daysElapsed);
  const maxExpense = expenses.length ? Math.max(...expenses.map((e) => e.amount)) : 0;
  const categoryTotals = {};
  expenses.forEach((x) => { categoryTotals[x.category] = (categoryTotals[x.category] || 0) + x.amount; });
  const topCatEntry = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0];
  const topCatName = topCatEntry ? topCatEntry[0] : "-";
  const topCatAmount = topCatEntry ? topCatEntry[1] : 0;

  if ($("#kpiChips")) {
    $("#kpiChips").innerHTML = `
      <span class="kpi-chip">🛍 Kategori terbesar: <b>${topCatName} (${money(topCatAmount)})</b></span>
      <span class="kpi-chip">📅 Rata-rata belanja: <b>${money(avgDailyExpense)}/hari</b></span>
      <span class="kpi-chip">⚡ Belanja tertinggi: <b>${money(maxExpense)}</b></span>
      <span class="kpi-chip">${previousUsed ? (change <= 0 ? `📉 Turun ${Math.abs(change)}% vs bln lalu` : `📈 Naik ${change}% vs bln lalu`) : "📊 Belum ada data bulan lalu"}</span>
    `;
  }

  const alerts = [];
  if (bp >= 100) {
    alerts.push({ type: "danger", text: `🚨 Batas bulanan terlampaui ${money(used - settings.budget)} (${Math.round(bp)}%). Tahan pengeluaran yang tidak mendesak.` });
  } else if (bp >= 90) {
    alerts.push({ type: "danger", text: `⚠️ Anggaran hampir habis: ${Math.round(bp)}% sudah terpakai. Sisa ${money(remainingBudget)}.` });
  } else if (bp >= 75) {
    alerts.push({ type: "warning", text: `⚠️ Anggaran bulanan telah terpakai ${Math.round(bp)}% (tersisa ${money(remainingBudget)}). Prioritaskan kebutuhan pokok.` });
  } else if (bp >= 50) {
    alerts.push({ type: "warning", text: `! Anggaran sudah terpakai ${Math.round(bp)}%. Pantau pengeluaran agar tetap sesuai rencana.` });
  } else if (settings.budget) {
    alerts.push({ type: "safe", text: `✓ Anggaran bulanan aman: sisa ${money(remainingBudget)} (${Math.round(100 - bp)}% tersisa untuk ${daysLeft} hari).` });
  }

  if (isCurrentMonth && settings.dailyBudget && todayUsed > settings.dailyBudget) {
    alerts.push({
      type: "danger",
      text: `⚠️ Belanja hari ini (${money(todayUsed)}) melebihi batas harian (${money(settings.dailyBudget)}).`
    });
  } else if (isCurrentMonth && safePerDay && todayUsed > safePerDay) {
    alerts.push({
      type: "warning",
      text: `⚠️ Belanja hari ini (${money(todayUsed)}) melebihi jatah aman harian (${money(safePerDay)}).`
    });
  }

  const breachedCategory = Object.entries(settings.categoryBudgets || {}).find(([c, limit]) => {
    const cUsed = sum(expenses.filter((x) => x.category === c));
    return limit && cUsed >= limit;
  });
  if (breachedCategory && alerts.length < 3) {
    const cUsed = sum(expenses.filter((x) => x.category === breachedCategory[0]));
    alerts.push({
      type: "danger",
      text: `⚠️ Kategori "${breachedCategory[0]}" melebihi batas (${money(cUsed)} dari ${money(breachedCategory[1])}).`
    });
  }

  if (alerts.length < 2 && previousUsed) {
    alerts.push({
      type: change > 20 ? "warning" : "safe",
      text: change <= 0
        ? `📉 Pengeluaran bulan ini lebih hemat ${Math.abs(change)}% dibanding bulan lalu.`
        : `📈 Pengeluaran bulan ini naik ${change}% dibanding bulan lalu. Pantau sisa alokasi.`
    });
  }

  if ($("#dashboardAlerts")) {
    $("#dashboardAlerts").innerHTML = alerts
      .slice(0, 3)
      .map((a) => `<li class="alert-${a.type}">${a.text}</li>`)
      .join("");
  }

  $("#notificationDot").style.display = bp >= 75 || (isCurrentMonth && settings.dailyBudget && todayUsed > settings.dailyBudget) ? "block" : "none";
  renderCategories(expenses);
  renderTx();
  renderBudgets();
  renderGoals();
  renderChart();
  attachChartEvents();
  renderReport();
  renderCalendar();
}
function renderCategories(expenses = monthTransactions().filter((transaction) => !transaction.income)) {
  let o = {};
  expenses.forEach((x) => (o[x.category] = (o[x.category] || 0) + x.amount));
  let rows = Object.entries(o).sort((a, b) => b[1] - a[1]),
    max = rows[0]?.[1] || 1;
  $("#categoryList").innerHTML = rows.length
    ? rows
        .map(
          ([c, n]) =>
            `<div class="category-row"><span class="category-icon">${icon(c)}</span><div><b>${c}</b><small>${Math.round((n / sum(expenses)) * 100)}% dari total</small></div><strong>${money(n)}</strong><div class="mini-bar"><i style="width:${(n / max) * 100}%"></i></div></div>`,
        )
        .join("")
    : '<p class="subtitle">Belum ada pengeluaran.</p>';
}
function txHTML(x) {
  return `<div class="transaction-row"><span class="tx-icon" style="background:${categoryColor(x.category)}22">${icon(x.category)}</span><div><div class="tx-name">${x.name}</div><div class="tx-meta">${x.category} · ${date(x.date)}${x.note ? ` · ${x.note}` : ""}</div></div><strong class="tx-amount ${x.income ? "positive-amount" : "negative"}">${x.income ? "+" : "-"}${money(x.amount)}</strong><div class="tx-actions"><button data-edit="${x.id}" title="Ubah">✎</button><button data-duplicate="${x.id}" title="Duplikat">⧉</button><button data-delete="${x.id}" title="Hapus">×</button></div></div>`;
}
function renderTx() {
  let tx = [...monthTransactions()].sort((a, b) => b.date.localeCompare(a.date));
  const allTx = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date));
  $("#recentTransactions").innerHTML =
    tx.slice(0, 4).map(txHTML).join("") ||
    '<p class="subtitle">Belum ada transaksi.</p>';
  let q = $("#searchTx").value.toLowerCase(),
    c = $("#filterCategory").value,
    type = $("#filterType").value,
    from = $("#filterFrom").value,
    to = $("#filterTo").value;
  $("#allTransactions").innerHTML =
    allTx
      .filter(
        (x) =>
          x.name.toLowerCase().includes(q) &&
          (!c || x.category === c) &&
          (!type || (type === "income") === !!x.income) &&
          (!$("#transactionMonth").value || x.date.slice(0, 7) === $("#transactionMonth").value) &&
          (!from || x.date >= from) &&
          (!to || x.date <= to),
      )
      .map(txHTML)
      .join("") || '<p class="subtitle">Tidak ada transaksi yang cocok.</p>';
}
function reportMonthData(month) {
  const transactions = monthTransactions(month);
  const income = getMonthIncome(month);
  const expense = getMonthExpense(month);
  const carryOver = getCarryOverBalance(month);
  const net = income - expense;
  const endingBalance = carryOver + net;
  const categories = {};
  transactions.filter((x) => !x.income).forEach((x) => { categories[x.category] = (categories[x.category] || 0) + x.amount; });
  return { transactions, income, expense, net, carryOver, endingBalance, categories };
}
function percentageChange(current, previous) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}
function renderReport() {
  if (!$("#rptIncome")) return;
  const current = reportMonthData(reportMonth);
  const previousKey = previousMonthKey(reportMonth);
  const previous = reportMonthData(previousKey);
  const incomeBase = current.income || getMonthSettings(reportMonth).income || 0;
  const savingsRatio = incomeBase ? Math.round((current.net / incomeBase) * 100) : 0;
  const ratioState = savingsRatio >= 20 ? "good" : savingsRatio >= 0 ? "neutral" : "bad";
  $("#rptIncome").textContent = money(current.income);
  $("#rptExpense").textContent = money(current.expense);
  $("#rptNet").textContent = `${current.net >= 0 ? "+" : ""}${money(current.net)}`;
  $("#rptNet").className = current.net >= 0 ? "positive-amount" : "negative";
  if ($("#rptEndingBalance")) {
    $("#rptEndingBalance").textContent = money(current.endingBalance);
    $("#rptEndingBalance").className = current.endingBalance >= 0 ? "positive-amount" : "negative";
    $("#rptCarryOverHint").textContent = current.carryOver !== 0
      ? `Termasuk sisa sebelumnya ${money(current.carryOver)}`
      : "Belum ada saldo bawaan sebelumnya";
  }
  $("#rptSavingsRatio").textContent = `${savingsRatio}%`;
  $("#rptSavingsRatio").className = ratioState;
  $("#rptSavingsHint").textContent = savingsRatio >= 20 ? "Bagus, tabungan di atas 20% pemasukan." : savingsRatio >= 0 ? "Coba tingkatkan porsi uang yang disisihkan." : "Pengeluaran melebihi pemasukan periode ini.";
  const compareItems = [
    ["Pemasukan", current.income, previous.income, "positive-amount"],
    ["Pengeluaran", current.expense, previous.expense, "negative"],
    ["Arus kas bersih", current.net, previous.net, current.net >= previous.net ? "positive-amount" : "negative"],
  ];
  $("#rptCompare").innerHTML = compareItems.map(([label, value, oldValue, color]) => {
    const change = percentageChange(value, oldValue);
    const direction = change > 0 ? "naik" : change < 0 ? "turun" : "tetap";
    return `<div class="compare-item"><span>${label}</span><strong class="${color}">${value >= 0 ? "+" : ""}${money(value)}</strong><small>${direction} ${Math.abs(change)}% vs ${monthLabel(previousKey)} <em>(${money(oldValue)})</em></small></div>`;
  }).join("");
  const monthKeys = [];
  for (let i = 2; i >= 0; i--) {
    const d = new Date(`${reportMonth}-01T00:00:00`);
    d.setMonth(d.getMonth() - i);
    monthKeys.push(isoDateLocal(d).slice(0, 7));
  }
  const categories = [...new Set(monthKeys.flatMap((month) => Object.keys(reportMonthData(month).categories)))];
  const categoryRows = categories.map((category) => {
    const values = monthKeys.map((month) => reportMonthData(month).categories[category] || 0);
    const max = Math.max(...values, 1);
    return `<div class="trend-row"><div class="trend-label"><b>${icon(category)} ${category}</b><strong>${money(values[2])}</strong></div><div class="trend-bars">${values.map((value, index) => `<div class="trend-bar-wrap" title="${monthLabel(monthKeys[index])}: ${money(value)}"><i style="height:${Math.max(4, (value / max) * 100)}%"></i><small>${compactMoney(value)}</small></div>`).join("")}</div><div class="trend-months">${monthKeys.map((month) => `<span>${monthLabel(month).split(" ")[0]}</span>`).join("")}</div></div>`;
  }).join("");
  $("#rptCategoryTrend").innerHTML = categoryRows || '<p class="subtitle">Belum ada data kategori pada periode ini.</p>';
  const days = daysInMonth(reportMonth);
  const activeDays = new Set(current.transactions.map((x) => x.date)).size;
  const avgCalendar = Math.round(current.expense / days);
  const avgActive = activeDays ? Math.round(current.expense / activeDays) : 0;
  $("#rptDailyAvg").innerHTML = `<div class="daily-report-grid"><div><small>RATA-RATA PER HARI KALENDER</small><strong>${money(avgCalendar)}</strong><span>${days} hari dalam ${monthLabel(reportMonth)}</span></div><div><small>RATA-RATA HARI TRANSAKSI</small><strong>${money(avgActive)}</strong><span>${activeDays} hari memiliki pengeluaran</span></div><div><small>HARI DENGAN PENGELUARAN TERBESAR</small><strong>${money(Math.max(0, ...current.transactions.filter((x) => !x.income).map((x) => x.amount)))}</strong><span>Transaksi terbesar di periode ini</span></div></div>`;
}
function renderCalendar() {
  if (!$("#calendarGrid")) return;
  const [year, month] = calendarMonth.split("-").map(Number);
  const firstDay = new Date(year, month - 1, 1).getDay();
  const offset = (firstDay + 6) % 7;
  const totalDays = new Date(year, month, 0).getDate();
  const monthTx = monthTransactions(calendarMonth);
  const byDate = monthTx.reduce((result, tx) => { (result[tx.date] ||= []).push(tx); return result; }, {});
  $("#calendarMonthLabel").textContent = monthLabel(calendarMonth);
  const headings = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((day) => `<div class="cal-weekday">${day}</div>`).join("");
  const blanks = Array.from({ length: offset }, () => '<div class="cal-cell empty"></div>').join("");
  const cells = Array.from({ length: totalDays }, (_, index) => {
    const day = index + 1;
    const dateKey = `${calendarMonth}-${String(day).padStart(2, "0")}`;
    const entries = byDate[dateKey] || [];
    const income = sum(entries.filter((x) => x.income));
    const expense = sum(entries.filter((x) => !x.income));
    const selected = $("#calDayDetail")?.dataset.date === dateKey;
    return `<button type="button" class="cal-cell ${selected ? "selected" : ""} ${entries.length ? "has-tx" : ""}" data-calendar-date="${dateKey}"><b>${day}</b>${entries.length ? `<span class="cal-dot"></span><small>${expense ? "−" + compactMoney(expense) : ""}${income ? " +" + compactMoney(income) : ""}</small>` : ""}</button>`;
  }).join("");
  $("#calendarGrid").innerHTML = headings + blanks + cells;
  $("#calendarGrid").querySelectorAll("[data-calendar-date]").forEach((button) => { button.onclick = () => showCalendarDay(button.dataset.calendarDate); });
}
function showCalendarDay(dateKey) {
  const detail = $("#calDayDetail");
  const entries = data.transactions.filter((x) => x.date === dateKey).sort((a, b) => Number(b.income) - Number(a.income));
  detail.dataset.date = dateKey;
  detail.style.display = "block";
  $("#calDayTitle").textContent = date(dateKey);
  $("#calDayTransactions").innerHTML = entries.map(txHTML).join("") || '<p class="subtitle">Tidak ada transaksi pada hari ini.</p>';
  renderCalendar();
}
function applyQuickFilter(filter) {
  activeQuickFilter = filter;
  const today = new Date();
  const todayKey = isoDateLocal(today);
  let from = "", to = "";
  if (filter === "today") from = to = todayKey;
  if (filter === "week") {
    const start = new Date(today);
    const day = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - day);
    from = isoDateLocal(start); to = todayKey;
  }
  if (filter === "month") from = `${todayKey.slice(0, 7)}-01`, to = `${todayKey.slice(0, 7)}-${String(daysInMonth(todayKey.slice(0, 7))).padStart(2, "0")}`;
  if (filter === "prevMonth") {
    const key = previousMonthKey(todayKey.slice(0, 7));
    from = `${key}-01`; to = `${key}-${String(daysInMonth(key)).padStart(2, "0")}`;
  }
  $("#transactionMonth").value = "";
  $("#filterFrom").value = from;
  $("#filterTo").value = to;
  $$(".qf-chip").forEach((button) => button.classList.toggle("active", button.dataset.qf === filter));
  renderTx();
}
function renderBudgets() {
  const settings = getMonthSettings();
  $("#categoryBudgets").innerHTML =
    Object.entries(settings.categoryBudgets || {})
      .map(([c, l]) => {
        let used = sum(monthTransactions().filter((x) => !x.income && x.category === c)),
          p = Math.min(100, (used / l) * 100);
        return `<article class="budget-item"><div><span>${icon(c)}</span><b>${c}</b><button data-remove-budget="${c}">×</button></div><strong>${money(used)} <small>/ ${money(l)}</small></strong><div class="progress-track"><i style="width:${p}%"></i></div><p>${Math.round(p)}% digunakan</p></article>`;
      })
      .join("") ||
    '<p class="subtitle">Tambahkan batas per kategori untuk mulai mengontrol belanja.</p>';
}
function goalAnalysis(goal) {
  const remaining = Math.max(0, goal.target - goal.saved);
  const deposits = (goal.deposits || []).filter((deposit) => deposit.amount > 0);
  const monthTotals = {};
  deposits.forEach((deposit) => { const key = deposit.date?.slice(0, 7); if (key) monthTotals[key] = (monthTotals[key] || 0) + deposit.amount; });
  const monthlyValues = Object.values(monthTotals);
  const avgMonthly = monthlyValues.length ? Math.round(sum(monthlyValues) / monthlyValues.length) : 0;
  const plannedMonthly = Number(goal.autoDeposit) || 0;
  const monthlyRate = plannedMonthly || avgMonthly;
  const today = new Date();
  let monthsLeft = 0;
  if (goal.deadline) {
    const targetDate = new Date(`${goal.deadline}T00:00:00`);
    monthsLeft = Math.max(1, (targetDate.getFullYear() - today.getFullYear()) * 12 + targetDate.getMonth() - today.getMonth());
  }
  const requiredMonthly = monthsLeft ? Math.ceil(remaining / monthsLeft) : 0;
  const estimatedMonths = monthlyRate ? Math.ceil(remaining / monthlyRate) : 0;
  let estimatedDate = "";
  if (estimatedMonths) {
    const d = new Date(today.getFullYear(), today.getMonth() + estimatedMonths, 1);
    estimatedDate = isoDateLocal(d).slice(0, 7);
  }
  const unrealistic = Boolean(goal.deadline && (!monthlyRate || monthlyRate < requiredMonthly));
  return { remaining, deposits, avgMonthly, monthlyRate, monthsLeft, requiredMonthly, estimatedMonths, estimatedDate, unrealistic };
}
function processAutomaticGoalDeposits() {
  const currentMonth = currentMonthKey();
  let changed = false;
  data.goals.forEach((goal) => {
    const amount = Number(goal.autoDeposit) || 0;
    if (!amount || goal.autoDepositLastMonth === currentMonth || (goal.deadline && currentMonth > goal.deadline.slice(0, 7))) return;
    const addDeposit = () => {
      const remaining = Math.max(0, (goal.target || 0) - (goal.saved || 0));
      const depositAmount = Math.min(amount, remaining);
      if (depositAmount) {
        goal.saved = (goal.saved || 0) + depositAmount;
        goal.deposits ||= [];
        goal.deposits.push({ id: crypto.randomUUID(), amount: depositAmount, date: isoDateLocal(), automatic: true });
        changed = true;
      }
      goal.autoDepositLastMonth = currentMonth;
    };
    if (goal.autoDepositConfirm) {
      if (confirm(`Catat setoran otomatis ${goal.name} sebesar ${money(amount)} untuk ${monthLabel(currentMonth)}?`)) addDeposit();
    } else addDeposit();
  });
  if (changed) save();
}
function renderGoals() {
  const sortedGoals = [...data.goals].sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.priority] ?? 1) - ({ high: 0, medium: 1, low: 2 }[b.priority] ?? 1));
  const priorityLabels = { high: "Tinggi", medium: "Sedang", low: "Rendah" };
  $("#goalList").innerHTML = sortedGoals.map((g) => {
    const analysis = goalAnalysis(g);
    const p = g.target ? Math.min(100, ((g.saved || 0) / g.target) * 100) : 0;
    const estimatedText = analysis.estimatedDate ? `Perkiraan selesai ${monthLabel(analysis.estimatedDate)}` : "Belum dapat diperkirakan";
    const deadlineText = g.deadline ? `Target ${date(g.deadline)} · perlu ${money(analysis.requiredMonthly)}/bulan` : "Belum ada tanggal target";
    const warning = analysis.unrealistic ? `<div class="goal-warning">⚠ Setoran ${analysis.monthlyRate ? money(analysis.monthlyRate) + "/bulan" : "belum diatur"} belum cukup untuk mengejar target.</div>` : "";
    return `<article class="goal-card"><button data-delete-goal="${g.id}" aria-label="Hapus target">×</button><span class="goal-priority priority-${g.priority}">${priorityLabels[g.priority] || "Sedang"}</span><span class="goal-icon">◎</span><h3>${g.name}</h3><strong>${money(g.saved || 0)}</strong><small>dari ${money(g.target)}</small><div class="progress-track purple-track"><i style="width:${p}%"></i></div><p>${Math.round(p)}% tercapai · ${deadlineText}</p><div class="goal-estimate">${estimatedText}${analysis.monthlyRate ? ` · rata-rata ${money(analysis.monthlyRate)}/bulan` : ""}</div>${warning}<div class="goal-actions"><button class="outline-button goal-deposit" data-deposit-goal="${g.id}">＋ Setor</button><button class="text-button" data-history-goal="${g.id}">Riwayat (${analysis.deposits.length})</button></div><div class="goal-history" id="goalHistory-${g.id}" hidden></div></article>`;
  }).join("") || '<div class="empty-state">Belum ada target. Mulai dengan satu tujuan kecil hari ini.</div>';
}
let currentChartDailyData = [];
function getChartDates() {
  const dates = [];
  if (chartPeriodMode === "7d") {
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dates.push(isoDateLocal(d));
    }
  } else {
    let targetMonth = selectedMonth;
    if (chartPeriodMode === "prevMonth") {
      targetMonth = previousMonthKey(selectedMonth);
    } else if (chartPeriodMode === "customMonth") {
      targetMonth = chartCustomMonthValue || selectedMonth;
    }
    const days = daysInMonth(targetMonth);
    for (let day = 1; day <= days; day++) {
      dates.push(`${targetMonth}-${String(day).padStart(2, "0")}`);
    }
  }
  return dates;
}
function renderChart() {
  if (!$("#cashflowSvg")) return;
  const dates = getChartDates();
  currentChartDailyData = dates.map((d) => {
    const dayTx = data.transactions.filter((x) => x.date === d);
    const inc = sum(dayTx.filter((x) => x.income));
    const exp = sum(dayTx.filter((x) => !x.income));
    return {
      date: d,
      income: inc,
      expense: exp,
      net: inc - exp,
    };
  });

  const dailyData = currentChartDailyData;
  const n = dailyData.length;
  if (!n) return;

  const rawMax = Math.max(100000, ...dailyData.map((d) => Math.max(d.income, d.expense)));
  const step = Math.ceil(rawMax / 4 / 50000) * 50000;
  const maxVal = Math.max(100000, step * 4);

  const padLeft = 60, padRight = 20, padTop = 20, padBottom = 32;
  const chartW = 640 - padLeft - padRight;
  const chartH = 230 - padTop - padBottom;

  const getX = (i) => padLeft + (i / Math.max(1, n - 1)) * chartW;
  const getY = (val) => padTop + chartH - (val / maxVal) * chartH;

  let gridSvg = "";
  for (let s = 0; s <= 4; s++) {
    const val = (s / 4) * maxVal;
    const y = getY(val);
    gridSvg += `
      <line x1="${padLeft}" y1="${y}" x2="${padLeft + chartW}" y2="${y}" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="3 3"/>
      <text x="${padLeft - 8}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#788c89">${compactMoney(val)}</text>
    `;
  }

  let xLabelsSvg = "";
  const labelStep = n <= 8 ? 1 : n <= 16 ? 2 : Math.ceil(n / 6);
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1 || i % labelStep === 0) {
      const x = getX(i);
      const dObj = new Date(dailyData[i].date + "T00:00:00");
      const labelText = chartPeriodMode === "7d"
        ? dObj.toLocaleDateString("id-ID", { day: "numeric", month: "short" })
        : String(dObj.getDate()).padStart(2, "0");
      xLabelsSvg += `<text x="${x}" y="${padTop + chartH + 18}" text-anchor="middle" font-size="10" fill="#788c89">${labelText}</text>`;
    }
  }

  let pathsSvg = "";
  if (chartVisibility.income) {
    const incPoints = dailyData.map((d, i) => `${getX(i)},${getY(d.income)}`).join(" ");
    const incArea = `M ${getX(0)},${padTop + chartH} L ${incPoints} L ${getX(n - 1)},${padTop + chartH} Z`;
    pathsSvg += `
      <path d="${incArea}" fill="url(#incomeGrad)"/>
      <polyline points="${incPoints}" fill="none" stroke="#1f9288" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    `;
  }

  if (chartVisibility.expense) {
    const expPoints = dailyData.map((d, i) => `${getX(i)},${getY(d.expense)}`).join(" ");
    const expArea = `M ${getX(0)},${padTop + chartH} L ${expPoints} L ${getX(n - 1)},${padTop + chartH} Z`;
    pathsSvg += `
      <path d="${expArea}" fill="url(#expenseGrad)"/>
      <polyline points="${expPoints}" fill="none" stroke="#df7055" stroke-width="3" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round"/>
    `;
  }

  $("#cashflowSvg").innerHTML = `
    <defs>
      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1f9288" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="#1f9288" stop-opacity="0.0"/>
      </linearGradient>
      <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#df7055" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#df7055" stop-opacity="0.0"/>
      </linearGradient>
    </defs>
    ${gridSvg}
    ${xLabelsSvg}
    ${pathsSvg}
    <g id="chartInteractiveGroup"></g>
  `;

  const totalInc = sum(dailyData.map((d) => d.income));
  const totalExp = sum(dailyData.map((d) => d.expense));
  const netCash = totalInc - totalExp;
  const maxIncItem = dailyData.reduce((prev, curr) => (curr.income > prev.income ? curr : prev), { income: 0, date: "" });
  const maxExpItem = dailyData.reduce((prev, curr) => (curr.expense > prev.expense ? curr : prev), { expense: 0, date: "" });
  const avgExp = Math.round(totalExp / dailyData.length);

  if ($("#chartSummaryCards")) {
    $("#chartSummaryCards").innerHTML = `
      <div class="chart-kpi-item">
        <small>PEMASUKAN TERTINGGI</small>
        <strong style="color:#1f9288">${money(maxIncItem.income)}</strong>
        <small>${maxIncItem.income ? date(maxIncItem.date) : "Tidak ada transaksi"}</small>
      </div>
      <div class="chart-kpi-item">
        <small>PENGELUARAN TERTINGGI</small>
        <strong style="color:#df7055">${money(maxExpItem.expense)}</strong>
        <small>${maxExpItem.expense ? date(maxExpItem.date) : "Tidak ada transaksi"}</small>
      </div>
      <div class="chart-kpi-item">
        <small>RATA-RATA HARIAN</small>
        <strong>${money(avgExp)}/hari</strong>
        <small>Total belanja ${money(totalExp)}</small>
      </div>
      <div class="chart-kpi-item">
        <small>ARUS KAS BERSIH</small>
        <strong style="color:${netCash > 0 ? '#1f9288' : netCash < 0 ? '#df7055' : 'inherit'}">${netCash > 0 ? '+' : ''}${money(netCash)}</strong>
        <small>${netCash > 0 ? 'Surplus keuangan' : netCash < 0 ? 'Defisit keuangan' : 'Seimbang'}</small>
      </div>
    `;
  }

  if ($("#chartDataTable tbody")) {
    $("#chartDataTable tbody").innerHTML = dailyData
      .map(
        (d) => `
          <tr>
            <td><b>${date(d.date)}</b></td>
            <td style="color:#1f9288">${d.income ? '+' + money(d.income) : 'Rp0'}</td>
            <td style="color:#df7055">${d.expense ? '-' + money(d.expense) : 'Rp0'}</td>
            <td style="font-weight:700; color:${d.net >= 0 ? '#1f9288' : '#df7055'}">${d.net >= 0 ? '+' : ''}${money(d.net)}</td>
          </tr>
        `
      )
      .join("");
  }
}
function attachChartEvents() {
  const svg = $("#cashflowSvg");
  const tooltip = $("#chartTooltip");
  if (!svg || !tooltip || svg.dataset.eventsAttached) return;
  svg.dataset.eventsAttached = "true";

  const padLeft = 60, padRight = 20, padTop = 20, padBottom = 32;
  const chartW = 640 - padLeft - padRight;
  const chartH = 230 - padTop - padBottom;

  const handlePointer = (e) => {
    if (!currentChartDailyData.length) return;
    const rect = svg.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const relativeX = clientX - rect.left;
    const svgX = (relativeX / rect.width) * 640;

    const n = currentChartDailyData.length;
    const fraction = Math.max(0, Math.min(1, (svgX - padLeft) / chartW));
    const index = Math.round(fraction * (n - 1));
    const item = currentChartDailyData[index];
    if (!item) return;

    const rawMax = Math.max(100000, ...currentChartDailyData.map((d) => Math.max(d.income, d.expense)));
    const step = Math.ceil(rawMax / 4 / 50000) * 50000;
    const maxVal = Math.max(100000, step * 4);

    const getX = (i) => padLeft + (i / Math.max(1, n - 1)) * chartW;
    const getY = (val) => padTop + chartH - (val / maxVal) * chartH;
    const x = getX(index);
    const yInc = getY(item.income);
    const yExp = getY(item.expense);

    const group = $("#chartInteractiveGroup");
    if (group) {
      let circles = "";
      if (chartVisibility.income) {
        circles += `<circle cx="${x}" cy="${yInc}" r="5" fill="#fff" stroke="#1f9288" stroke-width="2.5"/>`;
      }
      if (chartVisibility.expense) {
        circles += `<rect x="${x - 4.5}" y="${yExp - 4.5}" width="9" height="9" rx="2" fill="#fff" stroke="#df7055" stroke-width="2.5"/>`;
      }
      group.innerHTML = `
        <line x1="${x}" y1="${padTop}" x2="${x}" y2="${padTop + chartH}" stroke="#8cb5ae" stroke-width="1.5" stroke-dasharray="3 3"/>
        ${circles}
      `;
    }

    const tooltipLeft = Math.max(85, Math.min(rect.width - 85, (x / 640) * rect.width));
    const minY = Math.min(yInc, yExp);
    const tooltipTop = Math.max(15, (minY / 230) * rect.height);

    tooltip.style.left = `${tooltipLeft}px`;
    tooltip.style.top = `${tooltipTop}px`;
    tooltip.innerHTML = `
      <div class="chart-tooltip-date">${new Date(item.date + "T00:00:00").toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</div>
      <div class="chart-tooltip-row"><span>Pemasukan (───):</span><b style="color:#2ec4b6">+${money(item.income)}</b></div>
      <div class="chart-tooltip-row"><span>Pengeluaran (┈┈┈):</span><b style="color:#ff8566">-${money(item.expense)}</b></div>
      <div class="chart-tooltip-net"><span>Arus bersih:</span><b style="color:${item.net > 0 ? '#48cfb2' : item.net < 0 ? '#ff8566' : '#fff'}">${item.net > 0 ? '+' : ''}${money(item.net)}</b></div>
    `;
    tooltip.classList.add("show");
    tooltip.setAttribute("aria-hidden", "false");
  };

  const hidePointer = () => {
    const group = $("#chartInteractiveGroup");
    if (group) group.innerHTML = "";
    tooltip.classList.remove("show");
    tooltip.setAttribute("aria-hidden", "true");
  };

  svg.addEventListener("mousemove", handlePointer);
  svg.addEventListener("mouseleave", hidePointer);
  svg.addEventListener("touchstart", (e) => { handlePointer(e); }, { passive: true });
  svg.addEventListener("touchmove", (e) => { handlePointer(e); }, { passive: true });
  document.addEventListener("touchstart", (e) => {
    if (!svg.contains(e.target) && !tooltip.contains(e.target)) hidePointer();
  });
}
function modal(id) {
  $("#" + id).classList.add("open");
}
function close(id) {
  $("#" + id).classList.remove("open");
}
function go(p) {
  $$(".page").forEach((x) => x.classList.remove("active-page"));
  $("#" + p).classList.add("active-page");
  $$(".nav-link").forEach((x) =>
    x.classList.toggle("active", x.dataset.page === p),
  );
  const profileName = data.profile?.name || (currentUser?.email ? currentUser.email.split("@")[0] : "Pengguna");
  $("#pageTitle").textContent = {
    dashboard: `Selamat datang, ${profileName} 👋`,
    transaksi: "Transaksi keuangan",
    anggaran: "Anggaran bulanan",
    target: "Target tabungan",
    laporan: "Laporan keuangan",
    pengaturan: "Pengaturan",
  }[p];
  $("[data-dashboard-only]").style.display = p === "dashboard" ? "inline-flex" : "none";
  history.replaceState(null, "", "#" + p);
}
function closeMobileMenu() {
  $("#sidebar").classList.remove("open");
  $("#sidebarBackdrop").classList.remove("open");
  $("#menuToggle").setAttribute("aria-label", "Buka menu navigasi");
  $("#menuToggle").textContent = "☰";
}
function toggleMobileMenu() {
  const open = $("#sidebar").classList.toggle("open");
  $("#sidebarBackdrop").classList.toggle("open", open);
  $("#menuToggle").setAttribute("aria-label", open ? "Tutup menu navigasi" : "Buka menu navigasi");
  $("#menuToggle").textContent = open ? "×" : "☰";
}
$("#menuToggle").onclick = toggleMobileMenu;
$("#sidebarBackdrop").onclick = closeMobileMenu;
$$(".nav-link").forEach(
  (x) =>
    (x.onclick = (e) => {
      e.preventDefault();
      go(x.dataset.page);
      closeMobileMenu();
    }),
);
$$("[data-go]").forEach((x) => (x.onclick = () => go(x.dataset.go)));
$("#openExpense").onclick = () => {
  let f = $("#expenseForm");
  f.reset();
  f.id.value = "";
  refreshCategoryInputs();
  f.type.value = "expense";
  refreshCategoryInputs();
  f.date.value = isoDateLocal();
  $("#expenseTitle").textContent = "Catat transaksi";
  modal("expenseModal");
};
$("#openBudget").onclick = $("#openBudget2").onclick = () => {
  let f = $("#budgetForm"), settings = getMonthSettings();
  f.income.value = settings.income ? money(settings.income) : "";
  f.budget.value = settings.budget ? money(settings.budget) : "";
  f.dailyBudget.value = settings.dailyBudget ? money(settings.dailyBudget) : "";
  f.autoBudget.checked = Boolean(settings.autoBudget);
  f.rolloverBudget.checked = Boolean(settings.rolloverBudget);
  modal("budgetModal");
};
$("#openGoal").onclick = () => modal("goalModal");
$("#copyPreviousBudget").onclick = () => {
  const previousKey = previousMonthKey(selectedMonth);
  const directPrevious = data.monthSettings[previousKey];
  const fallbackPrevious = directPrevious ? { key: previousKey, settings: directPrevious } : getLatestSettingsBefore(selectedMonth);
  const previous = fallbackPrevious?.settings;
  if (!previous?.budget && !previous?.income) return toast("Belum ada anggaran di bulan sebelumnya untuk disalin.");
  if (!confirm(`Salin anggaran ${monthLabel(fallbackPrevious.key)} ke ${monthLabel(selectedMonth)}?`)) return;
  const baseBudget = typeof previous.baseBudget === "number" ? previous.baseBudget : Number(previous.budget) || 0;
  data.monthSettings[selectedMonth] = { ...structuredClone(previous), budget: baseBudget, baseBudget, categoryBudgets: structuredClone(previous.categoryBudgets || {}), rolloverAdded: false };
  save();
  toast("Anggaran bulan sebelumnya berhasil disalin");
};
$("#saveBudgetTemplate").onclick = () => {
  const name = prompt("Nama template anggaran:", data.budgetTemplate?.name || "Anggaran utama");
  if (!name?.trim()) return;
  const settings = getMonthSettings();
  data.budgetTemplate = { ...structuredClone(settings), name: name.trim(), categoryBudgets: structuredClone(settings.categoryBudgets || {}), rolloverAdded: false };
  save();
  toast("Template anggaran disimpan");
};
$("#applyBudgetTemplate").onclick = () => {
  if (!data.budgetTemplate) return toast("Belum ada template anggaran yang disimpan.");
  if (!confirm(`Gunakan template "${data.budgetTemplate.name}" untuk ${monthLabel(selectedMonth)}?`)) return;
  data.monthSettings[selectedMonth] = { ...structuredClone(data.budgetTemplate), categoryBudgets: structuredClone(data.budgetTemplate.categoryBudgets || {}), rolloverAdded: false };
  delete data.monthSettings[selectedMonth].name;
  save();
  toast("Template diterapkan ke anggaran bulan ini");
};
$("#addCategoryBudget").onclick = () => modal("categoryModal");
$("#addCategory").onclick = $("#addCategory2").onclick = () => openCategoryEditor();
$("#openRecurring").onclick = () => {
  renderRecurring();
  modal("recurringModal");
};
$$("[data-close]").forEach((x) => (x.onclick = () => close(x.dataset.close)));
$$(".currency-input").forEach((x) =>
  x.addEventListener("input", () => {
    let n = number(x.value);
    x.value = n ? money(n) : "";
  }),
);
$("#expenseForm").onsubmit = (e) => {
  e.preventDefault();
  let f = e.target,
    id = f.id.value,
    old = data.transactions.find((x) => x.id === id),
    x = {
      id: id || crypto.randomUUID(),
      name: f.name.value,
      category: f.category.value,
      amount: number(f.amount.value),
      date: f.date.value,
      income: f.type.value === "income",
    };
  x.note = f.note.value.trim();
  const receiptFile = f.receiptFile.files[0];
  if (receiptFile) {
    const reader = new FileReader();
    reader.onload = () => { x.receipt = reader.result; completeTransactionSave(x, old, id); };
    reader.readAsDataURL(receiptFile);
    return;
  }
  completeTransactionSave(x, old, id);
};
function completeTransactionSave(transaction, old, id) {
  if (old) Object.assign(old, transaction);
  else data.transactions.push(transaction);
  close("expenseModal");
  save();
  toast(id ? "Transaksi berhasil diperbarui" : "Transaksi berhasil disimpan");
}
$("#budgetForm").onsubmit = (e) => {
  e.preventDefault();
  const budgetValue = number(e.target.budget.value);
  data.monthSettings[selectedMonth] = {
    ...getMonthSettings(),
    income: number(e.target.income.value),
    budget: budgetValue,
    baseBudget: budgetValue,
    dailyBudget: number(e.target.dailyBudget.value),
    autoBudget: e.target.autoBudget.checked,
    rolloverBudget: e.target.rolloverBudget.checked,
    rolloverAdded: Boolean(getMonthSettings().rolloverAdded),
  };
  close("budgetModal");
  save();
  toast("Pengaturan bulanan disimpan");
};
$("#goalForm").onsubmit = (e) => {
  e.preventDefault();
  let f = e.target;
  data.goals.push({
    id: crypto.randomUUID(),
    name: f.name.value,
    target: number(f.target.value),
    saved: number(f.saved.value),
    deadline: f.deadline.value,
    priority: f.priority.value,
    autoDeposit: number(f.autoDeposit.value),
    autoDepositConfirm: f.autoDepositConfirm.checked,
    autoDepositLastMonth: "",
    deposits: [],
  });
  f.reset();
  close("goalModal");
  save();
  toast("Target tabungan dibuat");
};
$("#categoryForm").onsubmit = (e) => {
  e.preventDefault();
  const settings = getMonthSettings();
  settings.categoryBudgets ||= {};
  settings.categoryBudgets[e.target.category.value] = number(e.target.limit.value);
  data.monthSettings[selectedMonth] = settings;
  close("categoryModal");
  save();
  toast("Batas kategori disimpan");
};
$("#newCategoryForm").onsubmit = (e) => {
  e.preventDefault();
  const form = e.target, name = form.name.value.trim(), originalName = form.originalName.value;
  if (data.categories.some((category) => category.name.toLowerCase() === name.toLowerCase() && category.name !== originalName)) return toast("Kategori sudah ada");
  if (originalName) {
    const category = data.categories.find((item) => item.name === originalName);
    Object.assign(category, { name, type: form.type.value, icon: form.icon.value.trim() || "•", color: form.color.value });
    data.transactions.forEach((transaction) => { if (transaction.category === originalName) transaction.category = name; });
    Object.values(data.monthSettings).forEach((settings) => { if (settings.categoryBudgets?.[originalName] !== undefined) { settings.categoryBudgets[name] = settings.categoryBudgets[originalName]; delete settings.categoryBudgets[originalName]; } });
  } else data.categories.push({ name, type: form.type.value, icon: form.icon.value.trim() || "•", color: form.color.value });
  form.reset(); form.originalName.value = "";
  close("newCategoryModal");
  refreshCategoryInputs(); save(); renderCategoryManager();
  toast(originalName ? "Kategori berhasil diperbarui" : "Kategori berhasil ditambahkan");
};
function renderCategoryManager() {
  $("#categoryManager").innerHTML = data.categories.map((category) => `<div class="category-manage-row"><span class="category-icon" style="background:${category.color}22">${category.icon}</span><div><b>${category.name}</b><small>${category.type === "income" ? "Pemasukan" : "Pengeluaran"}</small></div><div><button class="text-button" data-edit-category="${category.name}">Ubah</button><button class="text-button danger-text" data-delete-category="${category.name}">Hapus</button></div></div>`).join("") || '<p class="subtitle">Belum ada kategori.</p>';
}
function openCategoryEditor(name = "") {
  const form = $("#newCategoryForm"), category = data.categories.find((item) => item.name === name);
  form.reset();
  $("#categoryMode").textContent = category ? "UBAH KATEGORI" : "KATEGORI BARU";
  $("#categoryTitle").textContent = category ? "Ubah kategori" : "Tambah kategori";
  if (category) { form.originalName.value = category.name; form.name.value = category.name; form.type.value = category.type; form.icon.value = category.icon; form.color.value = category.color; }
  modal("newCategoryModal");
}
$("#recurringForm").onsubmit = (e) => {
  e.preventDefault();
  let f = e.target;
  if (!f.name.value || !number(f.amount.value)) return;
  data.recurring.push({
    id: crypto.randomUUID(),
    name: f.name.value.trim(),
    category: f.category.value,
    amount: number(f.amount.value),
    type: f.type.value,
    frequency: f.frequency.value,
    day: Number(f.day.value) || 1,
    endDate: f.endDate.value,
    confirm: f.confirm.checked,
    lastGenerated: "",
  });
  f.reset();
  save();
  renderRecurring();
  toast("Transaksi rutin ditambahkan");
};
document.body.onclick = (e) => {
  let id = e.target.dataset.editCategory;
  if (id) { openCategoryEditor(id); return; }
  if ((id = e.target.dataset.deleteCategory)) {
    const hasTransactions = data.transactions.some((transaction) => transaction.category === id);
    if (hasTransactions) return toast("Kategori masih dipakai transaksi. Ubah kategorinya dulu sebelum menghapus.");
    if (confirm(`Hapus kategori ${id}?`)) { data.categories = data.categories.filter((category) => category.name !== id); refreshCategoryInputs(); save(); renderCategoryManager(); }
    return;
  }
  if ((id = e.target.dataset.duplicate)) {
    const source = data.transactions.find((transaction) => transaction.id === id);
    if (source) { const copy = { ...source, id: crypto.randomUUID(), date: isoDateLocal() }; data.transactions.push(copy); save(); toast("Transaksi berhasil diduplikat"); }
    return;
  }
  id = e.target.dataset.edit;
  if (id) {
    let x = data.transactions.find((y) => y.id === id),
      f = $("#expenseForm");
    f.id.value = x.id;
    f.name.value = x.name;
    f.type.value = x.income ? "income" : "expense";
    refreshCategoryInputs();
    f.category.value = x.category;
    f.amount.value = money(x.amount);
    f.note.value = x.note || "";
    f.date.value = x.date;
    $("#expenseTitle").textContent = "Ubah transaksi";
    modal("expenseModal");
  }
  if ((id = e.target.dataset.delete)) {
    if (confirm("Hapus transaksi ini?")) {
      data.transactions = data.transactions.filter((x) => x.id !== id);
      save();
      toast("Transaksi dihapus");
    }
  }
  if ((id = e.target.dataset.removeBudget)) {
    const settings = getMonthSettings();
    delete settings.categoryBudgets[id];
    data.monthSettings[selectedMonth] = settings;
    save();
  }
  if ((id = e.target.dataset.depositGoal)) {
    const goal = data.goals.find((item) => item.id === id), amount = number(prompt(`Setor ke ${goal.name} (Rp)`));
    if (amount) { goal.saved = Math.min(goal.target, (goal.saved || 0) + amount); goal.deposits ||= []; goal.deposits.push({ id: crypto.randomUUID(), amount, date: isoDateLocal(), automatic: false }); save(); toast("Setoran target berhasil disimpan"); }
  }
  if ((id = e.target.dataset.historyGoal)) {
    const goal = data.goals.find((item) => item.id === id);
    const history = $(`#goalHistory-${id}`);
    if (goal && history) {
      const deposits = [...(goal.deposits || [])].sort((a, b) => b.date.localeCompare(a.date));
      history.hidden = !history.hidden;
      history.innerHTML = deposits.length ? deposits.map((deposit) => `<div><span>${date(deposit.date)}${deposit.automatic ? " · otomatis" : ""}</span><strong>+${money(deposit.amount)}</strong></div>`).join("") : "<small>Belum ada riwayat setoran.</small>";
    }
  }
  if ((id = e.target.dataset.deleteGoal)) {
    const goal = data.goals.find((item) => item.id === id);
    if (goal && confirm(`Hapus target "${goal.name}"?`)) {
      data.goals = data.goals.filter((x) => x.id !== id);
      save();
      toast("Target tabungan dihapus");
    }
  }
  if ((id = e.target.dataset.removeRecurring)) {
    data.recurring = data.recurring.filter((x) => x.id !== id);
    save();
    renderRecurring();
  }
};
$("#dashboardMonth").value = selectedMonth;
$("#transactionMonth").value = selectedMonth;
if ($("#reportMonth")) $("#reportMonth").value = reportMonth;
if ($("#chartCustomMonth")) $("#chartCustomMonth").value = chartCustomMonthValue;
$("#dashboardMonth").onchange = (event) => {
  selectedMonth = event.target.value || currentMonthKey();
  $("#dashboardMonth").value = selectedMonth;
  $("#transactionMonth").value = selectedMonth;
  calendarMonth = selectedMonth;
  render();
};
$("#transactionMonth").onchange = (event) => {
  activeQuickFilter = "all";
  $$(".qf-chip").forEach((button) => button.classList.toggle("active", button.dataset.qf === "all"));
  renderTx();
};
if ($("#toggleIncomeLine")) {
  $("#toggleIncomeLine").onclick = () => {
    chartVisibility.income = !chartVisibility.income;
    $("#toggleIncomeLine").classList.toggle("active", chartVisibility.income);
    $("#toggleIncomeLine").setAttribute("aria-pressed", String(chartVisibility.income));
    renderChart();
  };
}
if ($("#toggleExpenseLine")) {
  $("#toggleExpenseLine").onclick = () => {
    chartVisibility.expense = !chartVisibility.expense;
    $("#toggleExpenseLine").classList.toggle("active", chartVisibility.expense);
    $("#toggleExpenseLine").setAttribute("aria-pressed", String(chartVisibility.expense));
    renderChart();
  };
}
if ($("#chartPeriod")) {
  $("#chartPeriod").onchange = (e) => {
    chartPeriodMode = e.target.value;
    if (chartPeriodMode === "customMonth") {
      $("#chartCustomMonth").style.display = "inline-block";
      $("#chartCustomMonth").value = chartCustomMonthValue;
    } else {
      $("#chartCustomMonth").style.display = "none";
    }
    renderChart();
  };
}
if ($("#chartCustomMonth")) {
  $("#chartCustomMonth").onchange = (e) => {
    chartCustomMonthValue = e.target.value || currentMonthKey();
    renderChart();
  };
}
if ($("#reportMonth")) {
  $("#reportMonth").onchange = (event) => { reportMonth = event.target.value || selectedMonth; renderReport(); };
}
if ($("#calPrev")) {
  $("#calPrev").onclick = () => {
    const d = new Date(`${calendarMonth}-01T00:00:00`);
    d.setMonth(d.getMonth() - 1);
    calendarMonth = isoDateLocal(d).slice(0, 7);
    $("#calDayDetail").style.display = "none";
    $("#calDayDetail").dataset.date = "";
    renderCalendar();
  };
  $("#calNext").onclick = () => {
    const d = new Date(`${calendarMonth}-01T00:00:00`);
    d.setMonth(d.getMonth() + 1);
    calendarMonth = isoDateLocal(d).slice(0, 7);
    $("#calDayDetail").style.display = "none";
    $("#calDayDetail").dataset.date = "";
    renderCalendar();
  };
}
$$(".qf-chip").forEach((button) => { button.onclick = () => applyQuickFilter(button.dataset.qf); });
$("#expenseForm").type.onchange = refreshCategoryInputs;
$("#recurringForm").type.onchange = () => options("#recurringCategory", $("#recurringForm").type.value);
$("#recurringForm").frequency.onchange = () => {
  const monthly = $("#recurringForm").frequency.value === "monthly";
  const label = $("#recurringForm").day.closest("label");
  if (label) label.firstChild.textContent = monthly ? "Tanggal tiap bulan (1–31)" : "Hari acuan 1–7 (Senin–Minggu)";
};
$$('[data-quick-amount]').forEach((button) => button.onclick = () => { $("#expenseForm").amount.value = money(+button.dataset.quickAmount); });
$("#searchTx").oninput = renderTx;
$("#filterCategory").onchange =
  $("#filterType").onchange =
  $("#filterFrom").onchange =
  $("#filterTo").onchange =
    renderTx;
$("#clearFilters").onclick = () => {
  $("#searchTx").value = "";
  $("#filterCategory").value = "";
  $("#filterType").value = "";
  $("#filterFrom").value = "";
  $("#filterTo").value = "";
  $("#transactionMonth").value = selectedMonth;
  activeQuickFilter = "all";
  $$(".qf-chip").forEach((button) => button.classList.toggle("active", button.dataset.qf === "all"));
  renderTx();
};
const recurringLabels = { daily: "Harian", weekly: "Mingguan", monthly: "Bulanan", yearly: "Tahunan" };
function recurringDateMatches(item, dateValue) {
  const d = new Date(`${dateValue}T00:00:00`);
  const anchorDay = Math.min(Math.max(Number(item.day) || 1, 1), 31);
  if (item.frequency === "daily") return true;
  // 1 = Senin sampai 7 = Minggu. Hari browser memakai 0 = Minggu.
  if (item.frequency === "weekly") return ((d.getDay() + 6) % 7) + 1 === Math.min(anchorDay, 7);
  if (item.frequency === "yearly") return d.getDate() === anchorDay && d.getMonth() === 0;
  return d.getDate() === Math.min(anchorDay, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
}
function generateRecurringTransactions() {
  const today = isoDateLocal();
  let generated = 0;
  data.recurring.forEach((item) => {
    if (item.endDate && today > item.endDate) return;
    if (!recurringDateMatches(item, today) || item.lastGenerated === today) return;
    const addRecurring = () => {
      data.transactions.push({ id: crypto.randomUUID(), name: item.name, category: item.category, amount: item.amount, date: today, income: item.type === "income", recurringId: item.id, note: "Transaksi rutin" });
      item.lastGenerated = today;
      generated++;
    };
    if (item.confirm) {
      if (confirm(`Catat transaksi rutin ${item.name} sebesar ${money(item.amount)} hari ini?`)) addRecurring();
      else item.lastGenerated = today;
    } else addRecurring();
  });
  if (generated) { save(); toast(`${generated} transaksi rutin dicatat`); }
}
function renderRecurring() {
  $("#recurringList").innerHTML =
    data.recurring
      .map((x) => `<div class="recurring-row"><span>${x.name}<small>${x.category} · ${recurringLabels[x.frequency] || "Bulanan"}${x.endDate ? ` · hingga ${date(x.endDate)}` : ""}${x.confirm ? " · perlu konfirmasi" : ""}</small></span><b class="${x.type === "income" ? "positive-amount" : "negative"}">${x.type === "income" ? "+" : "-"}${money(x.amount)}</b><button data-remove-recurring="${x.id}">×</button></div>`)
      .join("") || '<p class="subtitle">Belum ada transaksi rutin.</p>';
}
$("#exportCsv").onclick = () => {
  let csv =
    "Nama,Kategori,Jenis,Nominal,Tanggal\n" +
    data.transactions
      .map(
        (x) =>
          `"${x.name}",${x.category},${x.income ? "Pemasukan" : "Pengeluaran"},${x.amount},${x.date}`,
      )
      .join("\n");
  download(csv, "laporan-ruangdana.csv", "text/csv");
  toast("Laporan CSV berhasil diunduh");
};
function download(text, name, type) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
$("#backupData").onclick = () =>
  download(
    JSON.stringify(data, null, 2),
    "backup-ruangdana.json",
    "application/json",
  );
$("#restoreData").onchange = (e) => {
  let r = new FileReader();
  r.onload = () => {
    try {
      data = JSON.parse(r.result);
      save();
      toast("Data berhasil dipulihkan");
    } catch {
      toast("File backup tidak valid");
    }
  };
  r.readAsText(e.target.files[0]);
};
$("#toggleTheme").onclick = () => {
  document.body.classList.toggle("dark");
  localStorage.setItem(
    "ruangDanaTheme",
    document.body.classList.contains("dark"),
  );
  $("#toggleTheme").textContent = document.body.classList.contains("dark")
    ? "Gunakan mode terang"
    : "Aktifkan mode gelap";
};
if (localStorage.getItem("ruangDanaTheme") === "true")
  $("#toggleTheme").click();
$("#enableReminder").onclick = async () => {
  if (!("Notification" in window))
    return toast("Browser tidak mendukung notifikasi");
  let p = await Notification.requestPermission();
  $("#reminderStatus").textContent =
    p === "granted"
      ? "Notifikasi browser aktif."
      : "Izin notifikasi belum diberikan.";
  if (p === "granted") {
    new Notification("RuangDana siap mengingatkanmu");
    toast("Notifikasi berhasil diaktifkan");
  }
};
$("#notificationButton").onclick = () =>
  toast("Pantau batas anggaranmu secara berkala.");
if ($("#resetData")) {
  $("#resetData").onclick = () => {
    if (confirm("Kembalikan data contoh?")) {
      data = structuredClone(base);
      save();
    }
  };
}
function setSyncStatus(state, detail = "") {
  const labels = { saving: "● Menyimpan perubahan…", synced: "● Tersinkron", error: "● Gagal sinkron", offline: "● Belum tersinkron" };
  $("#syncStatus").textContent = labels[state];
  $("#syncStatus").dataset.state = state;
  if (detail) $("#cloudStatusDetail").textContent = detail;
}
function getCurrentWalletBalance(targetMonth = currentMonthKey()) {
  return getCarryOverBalance(targetMonth) + getMonthNet(targetMonth);
}
async function loadCloudData() {
  setSyncStatus("saving", "Memuat data dari cloud…");
  const { data: row, error } = await supabaseClient.from("user_data").select("data").eq("user_id", currentUser.id).maybeSingle();
  if (error) { setSyncStatus("error", "Data cloud gagal dimuat."); return toast("Gagal memuat data cloud."); }
  if (row?.data && Object.keys(row.data).length) {
    data = row.data;
    normalizeData();
    localStorage.setItem(storageKey(), JSON.stringify(data));
    setSyncStatus("synced", "Data cloud berhasil dimuat.");
  } else {
    // Akun baru: selalu mulai dari data kosong bersih milik pengguna ini, bukan data akun sebelumnya / demo.
    data = createEmptyAccountData(currentUser);
    normalizeData();
    await save();
  }
  generateRecurringTransactions();
  processAutomaticGoalDeposits();
  refreshCategoryInputs();
  renderCategoryManager();
  render();
  checkInitialOnboarding();
}
function setAuthMessage(message = "") { $("#authMessage").textContent = message; }
function setAuthenticated(user) {
  currentUser = user;
  let cachedData = null;
  try {
    const cached = localStorage.getItem(storageKey());
    if (cached) cachedData = JSON.parse(cached);
  } catch {
    cachedData = null;
  }
  data = cachedData || createEmptyAccountData(user);
  normalizeData();
  $("#authScreen").classList.add("hidden");
  const profileName = data.profile?.name || user.email?.split("@")[0] || "Pengguna";
  $("#profileEmail").textContent = user.email || "Akun terhubung";
  $("#profileName").textContent = profileName;
  $("#profileAvatar").textContent = profileName.slice(0, 2).toUpperCase();
  loadCloudData();
}
async function initAuth() {
  const config = window.SUPABASE_CONFIG;
  if (!config || config.url.includes("PASTE_") || config.anonKey.includes("PASTE_")) {
    setAuthMessage("Konfigurasi Supabase belum diisi. Lihat file supabase-config.js.");
    return;
  }
  supabaseClient = window.supabase.createClient(config.url, config.anonKey);
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session?.user) setAuthenticated(session.user);
  supabaseClient.auth.onAuthStateChange((event, sessionState) => {
    if (event === "SIGNED_OUT") {
      currentUser = null;
      data = createEmptyAccountData();
      $("#authScreen").classList.remove("hidden");
      return;
    }
    if (sessionState?.user && sessionState.user.id !== currentUser?.id) {
      setAuthenticated(sessionState.user);
    }
  });
}
$("#authSwitch").onclick = () => {
  authMode = authMode === "login" ? "signup" : "login";
  $("#authTitle").textContent = authMode === "login" ? "Masuk ke akunmu" : "Buat akun baru";
  $("#authHint").textContent = authMode === "login" ? "Masuk agar data keuanganmu tersimpan dan sama di semua perangkat." : "Daftar untuk menyimpan data keuanganmu secara privat di cloud.";
  $("#authSubmit").textContent = authMode === "login" ? "Masuk" : "Daftar";
  $("#authSwitch").textContent = authMode === "login" ? "Belum punya akun? Daftar" : "Sudah punya akun? Masuk";
  $("#authForm").password.autocomplete = authMode === "login" ? "current-password" : "new-password";
  setAuthMessage();
};
if ($("#authForgot")) {
  $("#authForgot").onclick = async () => {
    if (!supabaseClient) return setAuthMessage("Isi konfigurasi Supabase terlebih dahulu.");
    let email = $("#authForm").email.value.trim();
    if (!email) {
      email = prompt("Masukkan alamat email akunmu untuk menerima tautan reset kata sandi:");
      if (!email?.trim()) return;
      email = email.trim();
    }
    setAuthMessage("Mengirim tautan reset kata sandi…");
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: location.href });
    if (error) {
      setAuthMessage(error.message);
    } else {
      setAuthMessage("Tautan reset kata sandi telah dikirim ke email. Silakan periksa kotak masuk atau spam.");
      toast("Link reset kata sandi dikirim");
    }
  };
}
$("#syncNow").onclick = () => currentUser ? save().then(() => toast("Sinkronisasi selesai")) : toast("Silakan masuk terlebih dahulu");
$("#logoutButton").onclick = async () => {
  localStorage.removeItem(storageKey());
  localStorage.removeItem("ruangDanaPro");
  currentUser = null;
  data = createEmptyAccountData();
  if (supabaseClient) await supabaseClient.auth.signOut();
  location.reload();
};
$("#resetPassword").onclick = async () => { if (!supabaseClient || !currentUser?.email) return toast("Email akun belum tersedia"); const { error } = await supabaseClient.auth.resetPasswordForEmail(currentUser.email, { redirectTo: location.href }); toast(error ? "Gagal mengirim link reset" : "Link reset password dikirim ke emailmu"); };
$("#changePassword").onclick = async () => { const password = prompt("Masukkan kata sandi baru (minimal 6 karakter):"); if (!password || password.length < 6 || !supabaseClient) return toast("Kata sandi minimal 6 karakter"); const { error } = await supabaseClient.auth.updateUser({ password }); toast(error ? "Gagal mengubah kata sandi" : "Kata sandi berhasil diubah"); };
$("#authForm").onsubmit = async (e) => {
  e.preventDefault();
  if (!supabaseClient) return setAuthMessage("Isi konfigurasi Supabase terlebih dahulu.");
  const email = e.target.email.value.trim(), password = e.target.password.value;
  $("#authSubmit").disabled = true;
  setAuthMessage();
  const result = authMode === "login"
    ? await supabaseClient.auth.signInWithPassword({ email, password })
    : await supabaseClient.auth.signUp({ email, password });
  $("#authSubmit").disabled = false;
  if (result.error) return setAuthMessage(result.error.message);
  if (result.data.user && !result.data.session) return setAuthMessage("Cek email untuk mengonfirmasi akun, lalu masuk.");
  setAuthenticated(result.data.user);
};

// Pengaturan Profil
if ($("#profileForm")) {
  $("#profileForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("#settingProfileName").value.trim();
    if (!name) return toast("Nama profil tidak boleh kosong");
    data.profile ||= {};
    data.profile.name = name;
    save();
    toast("Profil berhasil diperbarui");
  };
}

// Onboarding Pengguna Baru
const onboardingSteps = [
  {
    icon: "🌟",
    title: "Selamat datang di RuangDana",
    desc: "Aplikasi keuangan pribadi yang bersih, cepat, dan privat. Seluruh data keuanganmu dapat tersimpan aman di cloud pribadi tanpa pelacak atau pihak ketiga.",
    features: [
      { label: "Privasi Maksimal", desc: "Data terlindungi Supabase Row Level Security dan salinan lokal di browsermu." },
      { label: "Fokus Esensial", desc: "Bebas iklan, tanpa akun multi-rekening yang rumit, dirancang khusus untuk kenyamanan pribadi." },
    ],
  },
  {
    icon: "◴",
    title: "Kendalikan Anggaran Bulanan",
    desc: "Atur batas belanja per bulan dan batas harian agar kamu selalu tahu jatah belanja aman setiap hari.",
    features: [
      { label: "Peringatan 50%, 75%, 90%, 100%", desc: "Dapatkan tanda peringatan sebelum pengeluaran bulanan atau harian melewati batas." },
      { label: "Template & Rollover", desc: "Simpan alokasi favoritmu sebagai template dan bawa sisa anggaran bulan lalu otomatis." },
    ],
  },
  {
    icon: "↕",
    title: "Catat Cepat & Transaksi Rutin",
    desc: "Tambahkan transaksi harian dalam hitungan detik dan kelola pengeluaran berulang tanpa perlu mengetik ulang.",
    features: [
      { label: "Transaksi Rutin", desc: "Langganan dan tagihan harian, mingguan, bulanan, atau tahunan otomatis tercatat saat jatuh tempo." },
      { label: "Grafik & Kalender Interaktif", desc: "Visualisasi arus kas yang ramah aksesibilitas dan kalender catatan per hari." },
    ],
  },
  {
    icon: "◎",
    title: "Wujudkan Target Tabungan",
    desc: "Rencanakan tujuan menabungmu dengan kalkulator estimasi tanggal selesai dan setoran otomatis.",
    features: [
      { label: "Deteksi Target Realistis", desc: "Peringatan dini otomatis jika target tabungan membutuhkan setoran di luar kemampuan." },
      { label: "Prioritas & Riwayat", desc: "Ketahui target mana yang paling penting dan pantau riwayat setorannya secara transparan." },
    ],
  },
];

let currentOnboardingStep = 0;
function renderOnboardingStep(index) {
  currentOnboardingStep = Math.max(0, Math.min(index, onboardingSteps.length - 1));
  const step = onboardingSteps[currentOnboardingStep];
  $("#onboardingStepEyebrow").textContent = `PANDUAN MEMULAI · LANGKAH ${currentOnboardingStep + 1} DARI ${onboardingSteps.length}`;
  $("#onboardingTitle").textContent = step.title;
  $("#onboardingBody").innerHTML = `
    <div class="onboarding-step-card">
      <div class="onboarding-icon">${step.icon}</div>
      <h3>${step.title}</h3>
      <p>${step.desc}</p>
      <div class="onboarding-features">
        ${step.features.map((f) => `<div class="onboarding-feature-item"><span>✓</span><div><strong>${f.label}:</strong> ${f.desc}</div></div>`).join("")}
      </div>
    </div>
  `;
  $$("#onboardingDots .dot").forEach((dot, i) => dot.classList.toggle("active", i === currentOnboardingStep));
  $("#onboardingPrev").disabled = currentOnboardingStep === 0;
  const isLast = currentOnboardingStep === onboardingSteps.length - 1;
  $("#onboardingNext").textContent = isLast ? "Selesai & Mulai ✓" : "Lanjut →";
}
function completeOnboarding() {
  data.profile ||= {};
  data.profile.onboarded = true;
  close("onboardingModal");
  save();
  toast("Selamat menjelajah RuangDana!");
}
if ($("#onboardingNext")) {
  $("#onboardingNext").onclick = () => {
    if (currentOnboardingStep < onboardingSteps.length - 1) {
      renderOnboardingStep(currentOnboardingStep + 1);
    } else {
      completeOnboarding();
    }
  };
}
if ($("#onboardingPrev")) {
  $("#onboardingPrev").onclick = () => {
    if (currentOnboardingStep > 0) {
      renderOnboardingStep(currentOnboardingStep - 1);
    }
  };
}
if ($("#onboardingSkip")) {
  $("#onboardingSkip").onclick = completeOnboarding;
}
if ($("#openOnboarding")) {
  $("#openOnboarding").onclick = () => {
    renderOnboardingStep(0);
    modal("onboardingModal");
  };
}
function checkInitialOnboarding() {
  if (!data.profile?.onboarded && $("#authScreen").classList.contains("hidden")) {
    renderOnboardingStep(0);
    modal("onboardingModal");
  }
}

// Reset Saldo Dompet ke Rp0
if ($("#openResetWallet")) {
  $("#openResetWallet").onclick = () => {
    const balanceNow = getCurrentWalletBalance();
    if ($("#resetWalletCurrentBalance")) {
      $("#resetWalletCurrentBalance").textContent = money(balanceNow);
    }
    const form = $("#resetWalletForm");
    if (form) {
      form.reset();
      const defaultRadio = form.querySelector('input[name="resetMode"][value="adjust"]');
      if (defaultRadio) defaultRadio.checked = true;
    }
    modal("resetWalletModal");
  };
}
if ($("#resetWalletForm")) {
  $("#resetWalletForm").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const mode = form.querySelector('input[name="resetMode"]:checked')?.value || "adjust";
    const resetGoals = Boolean(form.resetGoalsSaved?.checked);
    const balanceNow = getCurrentWalletBalance();

    if (mode === "adjust") {
      if (balanceNow === 0 && !resetGoals) {
        close("resetWalletModal");
        return toast("Saldo dompet saat ini sudah Rp0.");
      }
      if (balanceNow !== 0) {
        data.transactions.push({
          id: crypto.randomUUID(),
          name: "Reset saldo dompet",
          category: balanceNow > 0 ? "Lainnya" : "Pemasukan",
          amount: Math.abs(balanceNow),
          date: isoDateLocal(),
          income: balanceNow < 0,
          note: "Penyesuaian reset saldo dompet ke Rp0",
        });
      }
    } else {
      data.transactions = [];
      data.income = 0;
      Object.values(data.monthSettings || {}).forEach((settings) => {
        if (settings) settings.income = 0;
      });
    }

    if (resetGoals) {
      data.goals.forEach((goal) => {
        goal.saved = 0;
        goal.deposits = [];
      });
    }

    close("resetWalletModal");
    await save();
    toast("Saldo dompet berhasil direset ke Rp0");
  };
}

// Penghapusan Akun & Data Permanen
if ($("#openDeleteAccount")) {
  $("#openDeleteAccount").onclick = () => {
    $("#deleteConfirmationInput").value = "";
    $("#deleteAccountConfirmBtn").disabled = true;
    modal("deleteAccountModal");
  };
}
if ($("#deleteConfirmationInput")) {
  $("#deleteConfirmationInput").oninput = (e) => {
    const isMatch = e.target.value.trim() === "HAPUS SEMUA DATA";
    $("#deleteAccountConfirmBtn").disabled = !isMatch;
  };
}
if ($("#deleteAccountForm")) {
  $("#deleteAccountForm").onsubmit = async (e) => {
    e.preventDefault();
    if ($("#deleteConfirmationInput").value.trim() !== "HAPUS SEMUA DATA") return;
    const btn = $("#deleteAccountConfirmBtn");
    btn.disabled = true;
    btn.textContent = "Menghapus akun & data...";

    try {
      if (supabaseClient && currentUser) {
        const { error } = await supabaseClient.from("user_data").delete().eq("user_id", currentUser.id);
        if (error) console.error("Error deleting cloud row:", error);
        await supabaseClient.auth.signOut();
      }
      localStorage.removeItem(storageKey());
      localStorage.removeItem("ruangDanaPro");
      localStorage.removeItem("ruangDanaTheme");
      currentUser = null;
      data = createEmptyAccountData();
      close("deleteAccountModal");
      alert("Akun dan seluruh data keuangan Anda berhasil dihapus secara permanen.");
      location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "Hapus Akun & Data Permanen";
      toast("Gagal menghapus data. Silakan coba kembali.");
    }
  };
}
if (!hasSupabaseConfig()) {
  generateRecurringTransactions();
  processAutomaticGoalDeposits();
}
initAuth();
refreshCategoryInputs();
renderCategoryManager();
$("#today").textContent = new Date()
  .toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
  .toUpperCase();
render();
checkInitialOnboarding();
if (location.hash && $(location.hash)) go(location.hash.slice(1));
