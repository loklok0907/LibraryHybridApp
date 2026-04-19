const state = {
  token: localStorage.getItem("token") || "",
  user: JSON.parse(localStorage.getItem("user") || "null"),
  resources: [],
  selectedCategory: "",
  homeQuery: "",
  /** Suffix for GET /api/resources in dashboard list, e.g. "?title=foo" */
  adminResourceListQuery: "",
  adminResourcePage: 1,
  adminResourcePageSize: 5,
  adminResourceTableAllRows: [],
  adminResourcesPaginationMeta: { page: 1, totalPages: 1, total: 0 },
  _adminResourceListQueryKey: null,
  catalogError: "",
  noticeTimer: null,
  locale: localStorage.getItem("locale") || "en",
  detailBook: null,
  profileIdCardStored: ""
};

// Scanner dismiss logic is referenced by `applyLanguage()` during startup,
// so these must be initialized before that function runs.
let homeScanCameraEverStarted = false;
let homeScanSuccessRecorded = false;
let homeScanStartFailed = false;

/**
 * API 根網址：後端會對 `GET /` 注入 `<meta name="api-base">`。
 * 若用 Live Server / Vite 等開本機靜態頁（非 Node），meta 常為空，請求會誤打到靜態埠 → 改連 :3000。
 */
function getApiBase() {
  if (typeof window === "undefined") return "";
  const meta = document.querySelector('meta[name="api-base"]');
  const fromMeta = meta && meta.getAttribute("content");
  if (fromMeta != null && String(fromMeta).trim() !== "") {
    return String(fromMeta).trim().replace(/\/$/, "");
  }
  if (window.location.protocol === "file:") {
    return "http://127.0.0.1:3000";
  }
  const port = window.location.port;
  const host = window.location.hostname;
  const proto = window.location.protocol.replace(":", "");
  const knownDevStaticPorts = new Set([
    "5500",
    "5501",
    "8080",
    "5173",
    "4173",
    "1234",
    "4200"
  ]);
  if (port && knownDevStaticPorts.has(port)) {
    return `${proto}://${host}:3000`;
  }
  return "";
}

function apiUrl(path) {
  const p = path.startsWith("/") ? path : `/${path}`;
  const base = getApiBase();
  return base ? `${base}${p}` : p;
}

function displayUserName(user) {
  if (!user) {
    return "";
  }
  const ln = String(user.last_name || "").trim();
  const fn = String(user.first_name || "").trim();
  if (ln || fn) {
    return `${ln}${fn}`.trim() || user.username || "";
  }
  return user.username || "";
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeResourceFileHref(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (/^https?:\/\//i.test(s)) return s;
  return "";
}

function abbrevUrlText(u, max = 44) {
  const s = String(u || "");
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(0, max - 1))}…`;
}

/** Heuristic chapter / section headings for plain-text books (e.g. Project Gutenberg). */
function extractTxtToc(text) {
  const lines = String(text || "").split(/\r?\n/);
  const entries = [];
  const reEn =
    /^(?:CHAPTER|Chapter|BOOK|Book|Part|PART|LETTER|Letter|STORY|Story|VOLUME|Volume)\s+[IVXLCDM0-9A-Za-z].*$/i;
  const reZh = /^第[一二三四五六七八九十百零〇\d]+[章節回卷部篇集]\s*.*/;
  const skip = /^(The Project Gutenberg|START OF (THIS|THE) PROJECT|End of (the )?Project Gutenberg)/i;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length < 6 || line.length > 200) {
      continue;
    }
    if (skip.test(line)) {
      continue;
    }
    if (reEn.test(line) || reZh.test(line)) {
      entries.push({ title: line.slice(0, 160), lineIndex: i });
    }
  }
  return entries.slice(0, 150);
}

function scrollReaderToLine(preEl, lineIndex) {
  if (!preEl) {
    return;
  }
  const lhPx = parseFloat(getComputedStyle(preEl).lineHeight);
  const lh = Number.isFinite(lhPx) && lhPx > 0 ? lhPx : 21.7;
  preEl.scrollTop = Math.max(0, lineIndex * lh - 24);
}

function setBookReadPreviewBar(show, messageKey, mode = "login") {
  const bar = document.getElementById("bookReadPreviewBar");
  const textEl = document.getElementById("bookReadPreviewText");
  const btn = document.getElementById("bookReadPreviewLoginBtn");
  if (!bar || !textEl || !btn) {
    return;
  }
  if (show && messageKey) {
    textEl.textContent = t(messageKey);
    bar.dataset.previewMsg = messageKey;
    bar.dataset.previewMode = mode;
    btn.textContent = t(mode === "borrow" ? "readerPreviewGoBorrow" : "readerPreviewGoLogin");
    bar.classList.remove("hidden");
  } else {
    bar.classList.add("hidden");
    delete bar.dataset.previewMsg;
    delete bar.dataset.previewMode;
    textEl.textContent = "";
  }
}

function closeBookReadModal() {
  const modal = document.getElementById("bookReadModal");
  const iframe = document.getElementById("bookReadPdf");
  const pre = document.getElementById("bookReadPre");
  setBookReadPreviewBar(false);
  if (iframe) {
    iframe.src = "about:blank";
    iframe.classList.add("hidden");
  }
  if (pre) {
    pre.textContent = "";
    pre.classList.remove("book-read-pre--loading");
  }
  modal?.classList.add("hidden");
}

async function openInlineReader(book) {
  const rawFile = book.file_url != null ? String(book.file_url).trim() : "";
  let fmtUpper = getEffectiveResourceFileFormat(book);
  if (fmtUpper === "TEXT") fmtUpper = "TXT";
  const modal = document.getElementById("bookReadModal");
  const titleEl = document.getElementById("bookReadModalTitle");
  const tocEl = document.getElementById("bookReadToc");
  const pre = document.getElementById("bookReadPre");
  const iframe = document.getElementById("bookReadPdf");
  if (!modal || !tocEl || !pre || !iframe || !titleEl) {
    return;
  }
  titleEl.textContent = book.title || t("detailReadNow");
  modal.classList.remove("hidden");
  pre.classList.remove("hidden");
  setBookReadPreviewBar(false);

  if (fmtUpper === "PDF") {
    if (!rawFile || isPlaceholderCoverUrl(rawFile)) {
      closeBookReadModal();
      showNotice(t("detailReaderLoadFail"), "error");
      return;
    }
    if (!isLoggedIn()) {
      iframe.src = "about:blank";
      iframe.classList.add("hidden");
      pre.classList.remove("hidden");
      pre.textContent = "";
      pre.classList.remove("book-read-pre--loading");
      tocEl.innerHTML = `<p class="book-read-toc-hint">${escapeHtml(t("detailPdfTocHint"))}</p>`;
      setBookReadPreviewBar(true, "readerPdfGuestBlock", "login");
      return;
    }
    if (!book.user_active_borrow) {
      iframe.src = "about:blank";
      iframe.classList.add("hidden");
      pre.classList.remove("hidden");
      pre.textContent = "";
      pre.classList.remove("book-read-pre--loading");
      tocEl.innerHTML = `<p class="book-read-toc-hint">${escapeHtml(t("detailPdfTocHint"))}</p>`;
      setBookReadPreviewBar(true, "readerPdfBorrowBlock", "borrow");
      return;
    }
    pre.textContent = "";
    pre.classList.add("hidden");
    iframe.classList.remove("hidden");
    tocEl.innerHTML = `<p class="book-read-toc-hint">${escapeHtml(t("detailPdfTocHint"))}</p>`;
    iframe.src = rawFile;
    return;
  }

  if (fmtUpper !== "TXT") {
    closeBookReadModal();
    showNotice(t("detailReaderLoadFail"), "error");
    return;
  }

  iframe.classList.add("hidden");
  iframe.src = "about:blank";
  pre.classList.remove("hidden");
  pre.classList.add("book-read-pre--loading");
  pre.textContent = t("detailReaderLoading");
  tocEl.innerHTML = `<p class="book-read-toc-hint">${escapeHtml(t("detailReaderLoading"))}</p>`;

  const rid = Number(book.resource_id);
  try {
    const headers = {};
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    const res = await fetch(apiUrl(`/api/resources/${rid}/read-text`), { headers });
    const text = await res.text();
    if (!res.ok) {
      let msg = text || res.statusText;
      try {
        const j = JSON.parse(text);
        if (j && j.error) {
          msg = j.error;
        }
      } catch {
        /* not JSON */
      }
      throw new Error(msg);
    }
    pre.classList.remove("book-read-pre--loading");
    pre.textContent = text;
    const isPreview = res.headers.get("X-Library-Text-Preview") === "1";
    const borrowRequired = res.headers.get("X-Library-Borrow-Required") === "1";
    setBookReadPreviewBar(
      isPreview,
      borrowRequired ? "readerPreviewBorrowBanner" : "readerPreviewBanner",
      borrowRequired ? "borrow" : "login"
    );
    const toc = extractTxtToc(text);
    if (!toc.length) {
      tocEl.innerHTML = `<p class="book-read-toc-hint">${escapeHtml(t("detailReaderEmptyToc"))}</p>`;
    } else {
      tocEl.innerHTML = `<p class="book-read-toc-hint"><strong>${escapeHtml(t("detailTocHeading"))}</strong></p>${toc
        .map(
          (e) =>
            `<button type="button" class="book-read-toc-item" data-line="${e.lineIndex}">${escapeHtml(e.title)}</button>`
        )
        .join("")}`;
      tocEl.querySelectorAll(".book-read-toc-item").forEach((btn) => {
        btn.addEventListener("click", () => {
          const ln = Number(btn.getAttribute("data-line"));
          if (Number.isFinite(ln)) {
            scrollReaderToLine(pre, ln);
          }
        });
      });
    }
  } catch (err) {
    pre.classList.remove("book-read-pre--loading");
    pre.textContent = "";
    tocEl.innerHTML = `<p class="book-read-toc-hint">${escapeHtml(t("detailReaderLoadFail"))}</p>`;
    showNotice(toFriendlyMessage(err.message, t("detailReaderLoadFail")), "error");
  }
}

function initBookReadModal() {
  document.getElementById("bookReadModalClose")?.addEventListener("click", closeBookReadModal);
  document.getElementById("bookReadModalBackdrop")?.addEventListener("click", closeBookReadModal);
  document.getElementById("bookReadPreviewLoginBtn")?.addEventListener("click", () => {
    const bar = document.getElementById("bookReadPreviewBar");
    if (bar?.dataset.previewMode === "borrow") {
      closeBookReadModal();
      document.getElementById("detailBorrowPanel")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    closeBookReadModal();
    switchView("auth");
    switchAuthPanel("login");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const modal = document.getElementById("bookReadModal");
      if (modal && !modal.classList.contains("hidden")) {
        closeBookReadModal();
      }
    }
  });
}

const el = {
  viewHome: document.getElementById("view-home"),
  viewAuth: document.getElementById("view-auth"),
  viewDashboard: document.getElementById("view-dashboard"),
  viewBookDetail: document.getElementById("view-book-detail"),
  viewProfile: document.getElementById("view-profile"),
  goHomeBtn: document.getElementById("goHomeBtn"),
  goDashboardBtn: document.getElementById("goDashboardBtn"),
  headerAuthBtn: document.getElementById("headerAuthBtn"),
  headerProfileBtn: document.getElementById("headerProfileBtn"),
  closeBookDetailBtn: document.getElementById("closeBookDetailBtn"),
  closeProfileBtn: document.getElementById("closeProfileBtn"),
  profileForm: document.getElementById("profileForm"),
  bookDetailContent: document.getElementById("bookDetailContent"),
  homeCategoryList: document.getElementById("homeCategoryList"),
  homeBookGrid: document.getElementById("homeBookGrid"),
  homeFeaturedBanner: document.getElementById("homeFeaturedBanner"),
  resetCategoryBtn: document.getElementById("resetCategoryBtn"),
  homeSearchForm: document.getElementById("homeSearchForm"),
  homeSearchInput: document.getElementById("homeSearchInput"),
  catalogTotalStat: document.getElementById("catalogTotalStat"),
  catalogCategoryStat: document.getElementById("catalogCategoryStat"),
  dashboardCatalogCount: document.getElementById("dashboardCatalogCount"),
  dashboardCategoryCount: document.getElementById("dashboardCategoryCount"),
  dashboardSessionLabel: document.getElementById("dashboardSessionLabel"),
  dashboardAccessHint: document.getElementById("dashboardAccessHint"),
  dashTabSummaryBtn: document.getElementById("dashTabSummaryBtn"),
  dashTabBorrowBtn: document.getElementById("dashTabBorrowBtn"),
  dashTabUsersBtn: document.getElementById("dashTabUsersBtn"),
  dashTabResourcesBtn: document.getElementById("dashTabResourcesBtn"),
  dashPanelSummary: document.getElementById("dashPanelSummary"),
  dashPanelBorrow: document.getElementById("dashPanelBorrow"),
  dashPanelUsers: document.getElementById("dashPanelUsers"),
  dashPanelResources: document.getElementById("dashPanelResources"),
  borrowActions: document.getElementById("borrowActions"),
  borrowLoginHint: document.getElementById("borrowLoginHint"),
  usersAdminHint: document.getElementById("usersAdminHint"),
  addResourceBlock: document.getElementById("addResourceBlock"),
  resourceRoleHint: document.getElementById("resourceRoleHint"),
  loginForm: document.getElementById("loginForm"),
  registerForm: document.getElementById("registerForm"),
  authLoginTabBtn: document.getElementById("authLoginTabBtn"),
  authRegisterTabBtn: document.getElementById("authRegisterTabBtn"),
  sessionStatus: document.getElementById("sessionStatus"),
  logoutBtn: document.getElementById("logoutBtn"),
  homeSearchBtn: document.getElementById("homeSearchBtn"),
  /** Home ISBN scanner (must live on `el` so applyLanguage → updateHomeScannerDismissUI runs before late script consts). */
  homeIsbnScannerModal: document.getElementById("homeIsbnScannerModal"),
  homeIsbnScannerBackdrop: document.getElementById("homeIsbnScannerBackdrop"),
  homeIsbnScannerHeaderClose: document.getElementById("homeIsbnScannerHeaderClose"),
  scannerOpenFab: document.getElementById("scannerBtn"),
  scannerStripCloseFab: document.getElementById("scannerBtn2"),
  borrowOutput: document.getElementById("borrowOutput"),
  adminOutput: document.getElementById("adminOutput"),
  resourceList: document.getElementById("resourceList"),
  usersList: document.getElementById("usersList"),
  globalNotice: document.getElementById("globalNotice"),
  languageSelect: document.getElementById("languageSelect")
};

let adminUsersPage = 1;
const ADMIN_USERS_LIMIT = 10;
let lastAdminUsersPayload = null;
let adminUsersSearchQ = "";
let adminUsersKeywordDebounce = null;

const i18n = {
  en: {
    language: "Language",
    help: "Help",
    home: 'Home',
    about: "About",
    contact: "Contact",
    brandTitle: "Library Membership & Book Management",
    brandSubtitle: "Public catalog, member access, and circulation services",
    brandBannerTagline: "Discover · Borrow · Connect",
    notLoggedIn: "Not logged in",
    loginRegister: "Login/Register",
    logout: "Logout",
    catalog: "Catalog",
    dashboard: "Dashboard",
    librarySearch: "Library Search",
    searchPlaceholder: "Search title or author...",
    apiNetworkError:
      "Cannot reach the API. Use http://localhost:3000 (not file://), start the server (npm start), or set <meta name=\"api-base\"> to your backend URL.",
    apiInvalidJson:
      "The server returned non-JSON (wrong page or proxy). Confirm Node is running and the URL is correct.",
    search: "Search",
    collections: "Collections",
    browseCategories: "Browse Categories",
    showAll: "Show All",
    featuredShelf: "Featured Shelf",
    popularNew: "Popular and New Arrivals",
    catalogSummary: "Catalog Summary",
    catalogItems: "Catalog Items",
    categories: "Categories",
    guestAccess: "Guest Access",
    enabled: "Enabled",
    libraryServices: "Library Services",
    service1: "Browse the public catalog without login",
    service2: "Open any book cover to view details",
    service3: "Use Member Access for account login and registration",
    service4: "Use Dashboard for circulation and administration",
    catalogItem: "Catalog Item",
    bookDetails: "Book Details",
    backHome: "Back to Home",
    detailBorrowSection: "Borrow",
    detailBorrowLoginHint: "Sign in to borrow this book from the catalog.",
    detailGoLogin: "Sign in",
    detailBorrowThisBook: "Borrow this book",
    detailBorrowConfirmMessage: 'Borrow "{title}" for {days} days?',
    detailBorrowConfirmUntitled: "this item",
    detailBorrowOpenDashboardForm: "Open Dashboard borrow form (same API — ID & days filled in)",
    detailBorrowDaysLabel: "Loan period (days)",
    detailNoCopies: "There are no copies available to borrow.",
    detailBorrowSuccess: "Borrow successful. Due: {due}.",
    detailBorrowSuccessShort: "Borrow successful.",
    detailBorrowFail: "Could not complete borrow. Please try again.",
    detailEbookLabel: "E-book",
    detailEbookOpen: "Open or download",
    detailReadNow: "Read now",
    detailDownloadFile: "Download",
    detailPdfTocHint:
      "PDF: outline depends on the file. Use the viewer toolbar if your browser shows it.",
    detailReaderLoading: "Loading text…",
    detailReaderLoadFail: "Could not load the text. Try downloading the file.",
    detailReaderEmptyToc: "No chapter headings detected — scroll to read.",
    detailTocHeading: "Contents",
    detailEbookPlaceholderWarn:
      "This copy still uses a placeholder file URL (e.g. example.com). Reseed library_data.sql or update file_url / cover_url in the database.",
    readerPreviewBanner: "You are viewing a short preview. Sign in to read the full book in the library.",
    readerPreviewBorrowBanner:
      "Preview only. Borrow this book (see below on the book page) to read the full text or download.",
    readerPreviewGoLogin: "Sign in",
    readerPreviewGoBorrow: "Go to borrow",
    readerPdfGuestBlock: "Sign in to read this PDF in the library viewer (full file is not shown to guests).",
    readerPdfBorrowBlock: "Borrow this book first to read the full PDF in the library viewer.",
    detailEbookGuestHint: "Sign in to download the full file or read the complete text here.",
    detailEbookBorrowHint: "Borrow this book below to read the full text and download the file.",
    detailEbookNonInlineFormats:
      "In-browser reading supports PDF and TXT only. For other formats, sign in, borrow this book, then use Download.",
    detailMetaAuthor: "Author",
    detailMetaCategory: "Category",
    detailMetaTotalCopies: "Total copies",
    detailMetaAvailable: "Available copies",
    detailMetaDescription: "Description",
    detailMetaNoDescription: "No description provided.",
    resourceDetailType_1: "Physical book",
    resourceDetailType_2: "eBook / digital",
    resourceDetailType_3: "Magazine",
    resourceDetailType_other: "Other",
    borrowNoCopies: "No copies available.",
    borrowUserNotActive: "Your account cannot borrow books. Please contact staff.",
    profileBtn: "Profile",
    profilePageKicker: "Account",
    profilePageTitle: "My profile",
    profileBack: "Back",
    profileUsername: "Username",
    profileEmail: "Email",
    profileLastName: "Last name (surname)",
    profileFirstName: "First name (given name)",
    registerLastNamePlaceholder: "Last name",
    registerFirstNamePlaceholder: "First name",
    loginEmailPlaceholder: "Email",
    profilePhone: "Contact phone",
    profilePhoneEightPlaceholder: "8 digits",
    profilePhoneEightInvalid: "Contact phone must be exactly 8 digits.",
    profileMobilePhone: "Mobile number",
    profileMobilePhonePlaceholder: "8 digits",
    profileMobilePhoneInvalid: "Mobile number must be exactly 8 digits.",
    profileAddress: "Address 1",
    profileAddressPlaceholder: "e.g. 505 Hennessy Road, Causeway Bay, Hong Kong",
    profileIdCard: "National ID number",
    profileSave: "Save changes",
    profileLoadFail: "Could not load profile.",
    profileSaveSuccess: "Profile updated.",
    profileSaveFail: "Could not save profile.",
    profileRequiredFields:
      "Please fill last name, first name, username, email, phone (8 digits), and address.",
    profileEmailRequired: "Email is required.",
    profileNamesRequired: "Please fill last name and first name.",
    profileIdCardRequired: "National ID is required.",
    profileIdCardMaskedHint: "On file: {masked}",
    profileIdCardMainPlaceholder: "e.g. A684321",
    profileIdCardParenPlaceholder: "e.g. 4",
    profileIdCardParenAria: "One letter or digit inside parentheses",
    profileIdCardFormatHint:
      "Left: exactly 7 characters — 1 English letter + 6 digits. Right: 1 letter or digit inside the parentheses. Example: A684321 and 4.",
    profileIdCardReadOnlyHint: "Registered when you signed up. It cannot be changed here.",
    profileIdCardNotOnFile: "Not on file — please contact staff.",
    profileIdCardMissingOnAccount:
      "Your account has no national ID on file. Please contact staff.",
    profileIdCardInvalidFormat:
      "Invalid ID format. Left must be 7 characters (1 letter + 6 digits); right (inside brackets) exactly 1 character. Example A684321(4).",
    profilePhoneTaken: "This phone number is already used by another account.",
    emailInUse: "This email is already used by another account.",
    invalidEmailFormat: "Invalid email format.",
    memberServices: "Member Services",
    signManage: "Sign in to manage your library account",
    memberDesc: "Access borrowing history, returns, and membership-related actions from a single place.",
    memberPoint1: "Login for existing members",
    memberPoint2: "Register for a new account",
    memberPoint3: "Use dashboard tools after authentication",
    authentication: "Authentication",
    login: "Login",
    register: "Register",
    createAccount: "Create Account",
    phone: "Phone",
    email: "Email",
    password: "Password",
    username: "Username",
    loggedInAs: "Logged in: {name} (role {role})",
    registerSuccess: "Registration successful. Welcome {name}! You are now logged in.",
    loginSuccess: "Login successful. Welcome back {name}.",
    logoutSuccess: "You have logged out successfully.",
    dbConn: "Unable to connect to database. Please ensure PostgreSQL is running and settings are correct.",
    dbAuth: "Database username or password is incorrect. Please check backend .env settings.",
    emailExists: "This email is already registered. Please login or use another address.",
    missingRegisterFields:
      "Please fill last name, first name, username, phone (8 digits), national ID, email and password.",
    registerIdCardExists:
      "This national ID is already registered. Please login or use the correct ID if this is your account.",
    registerPhoneExists: "This phone number is already registered. Please login or use another number.",
    usernameTaken: "This username is already taken. Please choose another.",
    invalidCredentials: "Login failed: invalid email or password.",
    deactivated: "This account is deactivated. Please contact admin.",
    missingLoginFields: "Please enter email and password.",
    registerFail: "Registration failed. Please try again.",
    loginFail: "Login failed. Please try again.",
    categoryBooksCount: "{count} books",
    categoryType_1: "Literature",
    categoryType_2: "Technology",
    categoryType_other: "Uncategorized",
    categoryTypeFallback: "Category {type}",
    dashControlCenter: "Control Center",
    dashMenuTitle: "Dashboard Menu",
    dashTabSummary: "Summary",
    dashTabBorrow: "Borrow / Return",
    dashTabUsers: "Users",
    dashTabResources: "Catalog (admin)",
    dashOverviewKicker: "Overview",
    dashSummaryHeading: "Dashboard Summary",
    dashCurrentSession: "Current Session",
    guestSession: "Guest",
    dashAccessGuest: "Login to use borrowing and management functions.",
    dashAccessMember: "Member access enabled.",
    dashAccessAdmin: "Admin access enabled.",
    dashCirculationKicker: "Circulation",
    dashBorrowHeading: "Borrow / Return",
    borrowLoginHint: "Please login first to borrow, return, and view your borrow records.",
    borrowFormHeading: "Borrow Item",
    returnFormHeading: "Return Item",
    borrowBookBtn: "Borrow Book",
    borrowFormPrefilledHint: "Values were filled from the book page. Click Confirm to borrow.",
    returnBookBtn: "Return Book",
    borrowRecordsHeading: "My Borrow Records",
    borrowRecordsHeadingAdmin: "All User Borrow Records",
    borrowReturnRowBtn: "Return",
    borrowReturnConfirmMessage: "Return this loan (borrow ID {id})?",
    borrowPanelLoginFirst: "Please log in first.",
    borrowSectionCurrent: "On loan",
    borrowSectionHistory: "Past loans",
    borrowEmptyList: "No records.",
    borrowColBorrowId: "Borrow ID",
    borrowColUser: "User",
    borrowColResourceId: "Resource ID",
    borrowColTitle: "Title",
    borrowColBorrowedAt: "Borrowed at",
    borrowColDueAt: "Due",
    borrowColReturnedAt: "Returned at",
    borrowColFine: "Fine",
    borrowColStatus: "Status",
    borrowColDaysLeft: "Days left",
    borrowStatusOut: "On loan",
    borrowStatusReturned: "Returned",
    borrowSuccessReturnTitle: "Return recorded",
    borrowReturnFail: "Could not complete return. Please try again.",
    borrowHistoryLoadFail: "Could not load borrow records. Please try again.",
    dashAdminKicker: "Administration",
    dashUsersHeading: "Users",
    usersAdminHint: "Requires role 2 (admin).",
    adminCreateUserOpenBtn: "New account",
    createUserByAdminHeading: "Create library account",
    adminCreateRoleLabel: "Role",
    adminRoleOption2: "2 — Administrator",
    adminRoleOption1: "1 — Staff",
    adminRoleOption0: "0 — Member",
    adminCreateSubmit: "Create account",
    adminCreateUserSuccess: "Account created.",
    updateUserStatusHeading: "Filter users",
    updateUserStatusHint:
      "The list on the left filters as you type (partial match on email, phone, national ID, name, or internal ID).",
    adminStatusKeywordLabel: "Keyword",
    adminStatusAmbiguousMatch: "Several accounts match. Please enter a more specific keyword.",
    adminStatusUserNotFound: "No account matches that keyword.",
    adminUsersPrev: "Previous",
    adminUsersNext: "Next",
    adminUsersPageInfo: "Page {page} / {totalPages} · {total} users",
    adminUsersFilterPlaceholder: "Email, phone, ID, name, or internal ID…",
    dashCatalogMgmtKicker: "Catalog Management",
    dashResourcesHeading: "Books / Resources",
    refreshResources: "Refresh",
    resourceSearchBtn: "Search",
    addResourceHeading: "Add Resource (admin)",
    addResourceBtn: "Add Resource",
    resourceRoleHint: "Only administrators can open catalog management and add or edit resources.",
    addResourceIntroHint:
      "Fill in the fields below and click the button to add one catalog row. Title, author, type, and total copies are required. The table above updates after a successful add.",
    addResourceLabelTitle: "Title",
    addResourceLabelAuthor: "Author",
    addResourceLabelType: "Type",
    addResourceTypePlaceholder: "Select type",
    addResourceTypeInvalid: "Type must be 1 (physical book), 2 (e-book), or 3 (magazine).",
    addResourceTypeFieldHint:
      "Use 1 for a physical book, 2 for an e-book or digital file, 3 for a magazine. This code is stored in the database and shown in the Type column.",
    addResourceTypeOpt1: "1 — Physical book",
    addResourceTypeOpt2: "2 — eBook / digital",
    addResourceTypeOpt3: "3 — Magazine",
    addResourceLabelFileFormat: "File format",
    addResourceFileFormatHint:
      "Optional for physical books. For e-books, enter the format (e.g. PDF, EPUB, TXT) so the system can open or label the file correctly.",
    addResourceLabelCoverUrl: "Cover image URL",
    addResourceCoverUrlHint:
      "Address of the cover picture. You may use a site path such as /covers/my-book.jpg (file under public/) or a full https:// link.",
    addResourceLabelFileUrl: "File / full-text URL",
    addResourceFileUrlHint:
      "Link to the full text or downloadable file. E-books need this (and usually file format) so members can read or download after borrowing.",
    addResourceLabelTotalCopies: "Total copies",
    addResourceTotalCopiesHint:
      "How many loans can be active at the same time. For physical books, use the number of copies on the shelf. For e-books, 1 is normal; use a higher number only if you intentionally allow several simultaneous borrowers.",
    addResourceLabelDescription: "Description",
    addResourceDescriptionHint: "Short summary; shown on the public book detail page.",
    addResourceSuccess: "Resource added to the catalog.",
    adminResourcesEmpty: "No resources match the current filters.",
    adminResourcesPageInfo: "Page {page} / {totalPages} · {total} titles",
    adminResourcesJumpLabel: "Page no.",
    adminResourcesGoPageBtn: "Go",
    adminResourceColFileUrl: "File link",
    adminResourceColType: "Type",
    adminResourceColActions: "Stock / remove",
    adminResourceDelete: "Remove",
    adminResourceUpdateStock: "Set stock",
    adminResourceCopiesInputAria: "Total copies",
    adminResourceDeleteConfirm:
      "Remove this title from the catalog? It will disappear from the public list. Existing loans can still be returned.",
    adminResourceDeleted: "Title removed from the catalog.",
    adminResourceStockUpdated: "Total copies updated.",
    adminResourceStockTooLow: "Stock cannot be less than the number of copies currently on loan.",
    adminResourceStockInvalid: "Enter a whole number of copies (at least 1).",
    borrowResourceUnavailable: "This title is off catalog or cannot be borrowed.",
    resourceSearchTitlePlaceholder: "Filter by title",
    resourceSearchAuthorPlaceholder: "Filter by author",
    resourceSearchTypeAll: "All types",
    usersNone: "No users found.",
    usersColId: "Internal ID",
    usersColIdCard: "National ID",
    usersColRole: "Role",
    usersColStatus: "Status",
    adminUserStatusOpt0: "0 — Inactive",
    adminUserStatusOpt1: "1 — Active",
    adminUserTableSaved: "Saved.",
    adminLastAdminProtect: "Cannot remove the last administrator.",
    featuredPrev: "Previous featured book",
    featuredNext: "Next featured book",
    camOpen: "Starting up the camera...",
    isbnCode: "ISBN Code:",
    scanSuccessful: "Scan successful! ISBN: ",
    scanError: "Error: ",
    camError: "Failed to stop camera",
    scannerBtn: "Open Scanner",
    scannerFab: "ISBN",
    scannerCloseFab: "Close",
    scannerDismissBlocked:
      "After the camera is on, scan an ISBN successfully before closing the scanner.",
    scantitle: "Scan ISBN barcodes to quickly access book information.",
    camStartBtn: "Start Camera Scan ISBN",
    camStopBtn: "Close Camera",
    scanResult: "Not scanned yet.",
    homeSearchIsbnFallbackHint:
      "No book matched this ISBN in the catalog; the list is filtered by this code instead.",

    scanDescription: "Scan ISBN barcodes to quickly borrow or return books.",
    camOpen1: "Starting up the camera...",
    isbnCode1: "ISBN Code:",
    scanSuccessful1: "Scan successful! ISBN: ",
    scanError1: "Error: ",
    camError1: "Failed to stop camera",
    scannerBtn1: "Open Scanner",
    scannerBtn2: "Close Scanner",
    scantitle1: "Please ensure your camera is pointed at the barcode",
    camStartBtn1: "Start Camera Scan ISBN",
    camStopBtn1: "Close Camera",
    searching: "Searching for books: ",
    scanResult1: "Not scanned yet.",
    notBorrowed: "Not yet borrowed",

    helpHeader: "Help Center",
    helpIntro: "This guide helps you use the library system.",
    helpSearch: "Search: Enter the book title in the search box.",
    helpBorrow: "Borrow: Click the borrow button to take a book for 14 days.",
    helpReturn: "Return: Scan the ISBN code and bring books back to the counter before the due date.",
    helpFine: "Fines: Late returns will result in a small daily fee.",
    aboutHeader: "About Us",
    aboutIntro: "A quick overview of this system and what we offer.",
    aboutName: "System Name: Digital Library Manager.",
    aboutVersion: "Version: 1.0.4 Build 2024.",
    aboutGoal: "Goal: To make reading accessible for everyone in the city.",
    aboutBooks: "Collection: We have six books available for you.",
    aboutDev: "Developer: Built by the Library IT Department.",
    contactHeader: "Contact Information",
    contactIntro: "Use the channels below — we are happy to help.",
    contactEmail: "Email: support@library.com",
    contactOffice: "Office: Main Street Library Building",
    contactRoom: "Room: Level 2 Technical Suite",
    contactTime: "Hours: Open from 9 AM to 5 PM daily.",
    helpPageEyebrow: "How it works",
    aboutPageEyebrow: "Our service",
    contactPageEyebrow: "Get in touch",
    contactPhone: "Phone: +886-2-1234-5678 (main switchboard)"
  },
  "zh-TW": {
    language: "語言",
    help: "說明",
    home: '主頁',
    about: "關於",
    contact: "聯絡",
    brandTitle: "圖書會員與借閱管理系統",
    brandSubtitle: "公開館藏、會員登入與借還書服務",
    brandBannerTagline: "探索館藏 · 便捷借還 · 智慧連結",
    notLoggedIn: "尚未登入",
    loginRegister: "登入/註冊",
    logout: "登出",
    catalog: "館藏",
    dashboard: "後台",
    librarySearch: "圖書搜尋",
    searchPlaceholder: "搜尋書名或作者...",
    apiNetworkError:
      "無法連接到後端 API。請用 http://localhost:3000 開啟（勿用 file://）、執行 npm start，或在頁面設定 <meta name=\"api-base\" content=\"後端網址\">。",
    apiInvalidJson: "伺服器回傳的不是 JSON（可能連到錯誤頁面）。請確認 Node 已啟動且網址正確。",
    search: "搜尋",
    collections: "分類",
    browseCategories: "瀏覽分類",
    showAll: "顯示全部",
    featuredShelf: "精選書架",
    popularNew: "熱門與新進館藏",
    catalogSummary: "館藏摘要",
    catalogItems: "館藏數量",
    categories: "分類數量",
    guestAccess: "訪客瀏覽",
    enabled: "已啟用",
    libraryServices: "圖書館服務",
    service1: "訪客可直接瀏覽公開館藏",
    service2: "點選封面即可查看書籍詳情",
    service3: "登入/註冊可使用會員功能",
    service4: "後台可操作借還書與管理",
    catalogItem: "館藏項目",
    bookDetails: "書籍詳情",
    backHome: "返回首頁",
    detailBorrowSection: "借書",
    detailBorrowLoginHint: "請先登入，才能從館藏借閱本書。",
    detailGoLogin: "前往登入",
    detailBorrowThisBook: "借閱本書",
    detailBorrowConfirmMessage: "確定借閱《{title}》共 {days} 天？",
    detailBorrowConfirmUntitled: "此書目",
    detailBorrowOpenDashboardForm: "在後台開啟借閱表單（同一 API，已帶入編號與天數）",
    detailBorrowDaysLabel: "借閱天數",
    detailNoCopies: "目前暫無可借副本。",
    detailBorrowSuccess: "借閱成功，應還日期：{due}。",
    detailBorrowSuccessShort: "借閱成功。",
    detailBorrowFail: "借閱失敗，請稍後再試。",
    detailEbookLabel: "電子書",
    detailEbookOpen: "開啟或下載",
    detailReadNow: "立即閱讀",
    detailDownloadFile: "下載檔案",
    detailPdfTocHint: "PDF：目錄視檔案而定，請使用瀏覽器內建 PDF 工具列（若有大綱）。",
    detailReaderLoading: "正在載入全文…",
    detailReaderLoadFail: "無法載入全文，請改為下載檔案後閱讀。",
    detailReaderEmptyToc: "未偵測到章節標題，請直接捲動閱讀。",
    detailTocHeading: "目錄",
    detailEbookPlaceholderWarn:
      "此書仍為範例檔案網址（如 example.com）。請重新執行 library_data.sql 種子資料，或在資料庫更新 file_url、cover_url。",
    readerPreviewBanner: "目前為試閱：僅顯示開頭片段。登入後可在此閱讀全文。",
    readerPreviewBorrowBanner: "目前為試閱。請先在書籍頁面下方辦理「借書」後，才可閱讀全文與下載。",
    readerPreviewGoLogin: "前往登入",
    readerPreviewGoBorrow: "前往借書",
    readerPdfGuestBlock: "請先登入，才能在此線上閱讀 PDF（訪客不顯示完整檔案）。",
    readerPdfBorrowBlock: "請先辦理借書，才能在此閱讀完整 PDF。",
    detailEbookGuestHint: "請登入後即可下載全文，或在此閱讀完整內容。",
    detailEbookBorrowHint: "請先在下方辦理借書，才可閱讀全文與下載檔案。",
    detailEbookNonInlineFormats:
      "線上「立即閱讀」僅支援 PDF 與 TXT。若為 EPUB 等其他格式，請登入、先完成借書後再使用「下載檔案」開啟。",
    detailMetaAuthor: "作者",
    detailMetaCategory: "類型",
    detailMetaTotalCopies: "總本數",
    detailMetaAvailable: "可借本數",
    detailMetaDescription: "簡介",
    detailMetaNoDescription: "尚未提供簡介。",
    resourceDetailType_1: "紙本／實體書",
    resourceDetailType_2: "電子書／數位",
    resourceDetailType_3: "期刊雜誌",
    resourceDetailType_other: "其他",
    borrowNoCopies: "沒有可借副本。",
    borrowUserNotActive: "此帳號目前無法借書，請洽館方。",
    profileBtn: "個人資料",
    profilePageKicker: "會員帳號",
    profilePageTitle: "個人資料",
    profileBack: "返回",
    profileUsername: "使用者名稱",
    profileEmail: "電子郵件",
    profileLastName: "姓氏",
    profileFirstName: "名字",
    registerLastNamePlaceholder: "姓氏",
    registerFirstNamePlaceholder: "名字",
    loginEmailPlaceholder: "電子郵件",
    profilePhone: "聯絡電話",
    profilePhoneEightPlaceholder: "8位數字",
    profilePhoneEightInvalid: "聯絡電話須為 8 位數字。",
    profileMobilePhone: "電話號碼",
    profileMobilePhonePlaceholder: "8位數字",
    profileMobilePhoneInvalid: "電話號碼須為 8 位數字。",
    profileAddress: "地址1",
    profileAddressPlaceholder: "例：香港銅鑼灣軒尼詩道505號",
    profileIdCard: "身份證字號",
    profileSave: "儲存變更",
    profileLoadFail: "無法載入個人資料。",
    profileSaveSuccess: "個人資料已更新。",
    profileSaveFail: "無法儲存個人資料。",
    profileRequiredFields: "請完整填寫姓氏、名字、使用者名稱、電子郵件、電話（8 位數字）與住宅地址。",
    profileEmailRequired: "請填寫電子郵件。",
    profileNamesRequired: "請填寫姓氏與名字。",
    profileIdCardRequired: "請填寫身份證字號。",
    profileIdCardMaskedHint: "目前登記：{masked}",
    profileIdCardMainPlaceholder: "例：A684321",
    profileIdCardParenPlaceholder: "例：4",
    profileIdCardParenAria: "括號內 1 個英數字",
    profileIdCardFormatHint:
      "左欄固定 7 碼：1 個英文字母 + 6 個數字；括號內固定 1 個英數字（括號已顯示）。例：左 A684321、右 4。",
    profileIdCardReadOnlyHint: "於註冊時登記，此處無法修改。",
    profileIdCardNotOnFile: "尚無紀錄，請洽館方。",
    profileIdCardMissingOnAccount: "此帳號未登記身分證，請洽館方處理。",
    profileIdCardInvalidFormat:
      "身分證格式不正確：左欄須為 7 碼（1 英文 + 6 數字），括號內須為 1 碼英數字。例 A684321(4)。",
    profilePhoneTaken: "此電話已被其他帳號使用。",
    emailInUse: "此電子郵件已被其他帳號使用。",
    invalidEmailFormat: "電子郵件格式不正確。",
    memberServices: "會員服務",
    signManage: "登入以管理你的圖書帳號",
    memberDesc: "可查看借閱記錄、辦理歸還，以及使用會員相關功能。",
    memberPoint1: "既有會員登入",
    memberPoint2: "新用戶註冊帳號",
    memberPoint3: "登入後可使用後台功能",
    authentication: "帳號驗證",
    login: "登入",
    register: "註冊",
    createAccount: "建立帳號",
    phone: "電話",
    email: "電子郵件",
    password: "密碼",
    username: "使用者名稱",
    loggedInAs: "已登入：{name}（角色 {role}）",
    registerSuccess: "註冊成功，歡迎 {name}！系統已自動登入。",
    loginSuccess: "登入成功，歡迎回來 {name}。",
    logoutSuccess: "你已成功登出。",
    dbConn: "無法連線到資料庫，請確認 PostgreSQL 已啟動且設定正確。",
    dbAuth: "資料庫帳號或密碼錯誤，請檢查後端 .env 設定。",
    emailExists: "此電子郵件已註冊，請直接登入或改用其他信箱。",
    missingRegisterFields: "請完整填寫姓氏、名字、使用者名稱、電話（8 位數字）、身份證字號、電子郵件與密碼。",
    registerIdCardExists: "此身份證字號已註冊，請直接登入；若為本人請確認輸入是否正確。",
    registerPhoneExists: "此電話號碼已註冊，請直接登入或改用其他號碼。",
    usernameTaken: "此使用者名稱已被使用，請換一個。",
    invalidCredentials: "登入失敗：電子郵件或密碼不正確。",
    deactivated: "此帳號目前已停用，請聯絡管理員。",
    missingLoginFields: "請輸入電子郵件與密碼。",
    registerFail: "註冊失敗，請稍後再試。",
    loginFail: "登入失敗，請稍後再試。",
    categoryBooksCount: "{count} 本",
    categoryType_1: "文學／小說",
    categoryType_2: "科技與電腦",
    categoryType_other: "未分類",
    categoryTypeFallback: "分類 {type}",
    dashControlCenter: "控制台",
    dashMenuTitle: "後台選單",
    dashTabSummary: "概覽",
    dashTabBorrow: "借／還書",
    dashTabUsers: "使用者",
    dashTabResources: "館藏管理（管理員）",
    dashOverviewKicker: "總覽",
    dashSummaryHeading: "後台摘要",
    dashCurrentSession: "目前登入",
    guestSession: "訪客",
    dashAccessGuest: "請先登入以使用借還書與管理功能。",
    dashAccessMember: "已啟用會員權限。",
    dashAccessAdmin: "已啟用管理員權限。",
    dashCirculationKicker: "流通作業",
    dashBorrowHeading: "借／還書",
    borrowLoginHint: "請先登入，才能借還書並查看借閱紀錄。",
    borrowFormHeading: "借書",
    returnFormHeading: "還書",
    borrowBookBtn: "確認借書",
    borrowFormPrefilledHint: "已從書籍頁帶入資源編號與天數，請按「確認借書」完成。",
    returnBookBtn: "確認還書",
    borrowRecordsHeading: "我的借閱紀錄",
    borrowRecordsHeadingAdmin: "全館借閱紀錄",
    borrowReturnRowBtn: "還書",
    borrowReturnConfirmMessage: "確定歸還此筆借閱（借閱編號 {id}）？",
    borrowPanelLoginFirst: "請先登入。",
    borrowSectionCurrent: "借出中",
    borrowSectionHistory: "歷史紀錄",
    borrowEmptyList: "尚無紀錄。",
    borrowColBorrowId: "借閱編號",
    borrowColUser: "借閱者",
    borrowColResourceId: "資源編號",
    borrowColTitle: "書名",
    borrowColBorrowedAt: "借出時間",
    borrowColDueAt: "應還日期",
    borrowColReturnedAt: "歸還時間",
    borrowColFine: "罰款",
    borrowColStatus: "狀態",
    borrowColDaysLeft: "剩餘天數",
    borrowStatusOut: "借出中",
    borrowStatusReturned: "已歸還",
    borrowSuccessReturnTitle: "還書已完成",
    borrowReturnFail: "還書失敗，請稍後再試。",
    borrowHistoryLoadFail: "無法載入借閱紀錄，請稍後再試。",
    dashAdminKicker: "管理",
    dashUsersHeading: "使用者",
    usersAdminHint: "需要管理員角色（角色 2）。",
    adminCreateUserOpenBtn: "新增帳號",
    createUserByAdminHeading: "建立圖書館帳號",
    adminCreateRoleLabel: "角色",
    adminRoleOption2: "2 — 管理員",
    adminRoleOption1: "1 — 館員",
    adminRoleOption0: "0 — 會員",
    adminCreateSubmit: "建立帳號",
    adminCreateUserSuccess: "帳號已建立。",
    updateUserStatusHeading: "篩選使用者",
    updateUserStatusHint:
      "輸入時左側名單會即時篩選（部分比對電子郵件、電話、身份證、姓名或系統編號）。",
    adminStatusKeywordLabel: "關鍵字",
    adminStatusAmbiguousMatch: "有多個帳號符合，請輸入更精確的關鍵字。",
    adminStatusUserNotFound: "找不到符合此關鍵字的帳號。",
    adminUsersPrev: "上一頁",
    adminUsersNext: "下一頁",
    adminUsersPageInfo: "第 {page} / {totalPages} 頁 · 共 {total} 人",
    adminUsersFilterPlaceholder: "電子郵件、電話、身份證、姓名或系統編號…",
    dashCatalogMgmtKicker: "館藏維護",
    dashResourcesHeading: "書籍／資源",
    refreshResources: "重新整理",
    resourceSearchBtn: "搜尋",
    addResourceHeading: "新增資源（管理員）",
    addResourceBtn: "新增資源",
    resourceRoleHint: "僅管理員可使用館藏管理及新增、修改資源。",
    addResourceIntroHint:
      "依下方欄位填寫後按按鈕，即可新增一筆館藏。書名、作者、類型與總本數為必填。成功後上方列表會更新。",
    addResourceLabelTitle: "書名",
    addResourceLabelAuthor: "作者",
    addResourceLabelType: "類型",
    addResourceTypePlaceholder: "請選擇類型",
    addResourceTypeInvalid: "類型必須為 1（紙本）、2（電子書）或 3（雜誌）。",
    addResourceTypeFieldHint:
      "1 = 紙本／實體書；2 = 電子書或其他數位檔（請盡量填寫檔案格式、封面與檔案網址）；3 = 期刊雜誌。此代碼會寫入資料庫並顯示在列表的「類型」欄。",
    addResourceTypeOpt1: "1 — 紙本／實體書",
    addResourceTypeOpt2: "2 — 電子書／數位",
    addResourceTypeOpt3: "3 — 期刊雜誌",
    addResourceLabelFileFormat: "檔案格式",
    addResourceFileFormatHint:
      "紙本可留空。電子書請填例如 PDF、EPUB、TXT，方便系統辨識或線上開啟方式。",
    addResourceLabelCoverUrl: "封面圖片網址",
    addResourceCoverUrlHint:
      "封面圖的網址。可使用站內路徑（如 /covers/xxx.jpg，對應 public 資料夾）或完整 https:// 連結。",
    addResourceLabelFileUrl: "全文／檔案網址",
    addResourceFileUrlHint:
      "全文或下載檔的連結。電子書務必填寫（並建議填檔案格式），會員借閱後才能線上閱讀或下載。",
    addResourceLabelTotalCopies: "總本數（可同時借出上限）",
    addResourceTotalCopiesHint:
      "同一時間最多允許幾筆「借出中」。紙本請填實體複本數；電子書通常填 1，若刻意開放多人同時借閱同一檔再提高數字。",
    addResourceLabelDescription: "簡介",
    addResourceDescriptionHint: "簡短說明；會顯示在公開的書籍詳情頁。",
    addResourceSuccess: "已成功新增館藏。",
    adminResourcesEmpty: "沒有符合條件的館藏。",
    adminResourcesPageInfo: "第 {page} / {totalPages} 頁 · 共 {total} 筆書目",
    adminResourcesJumpLabel: "頁碼",
    adminResourcesGoPageBtn: "前往",
    adminResourceColFileUrl: "檔案／全文網址",
    adminResourceColType: "類型",
    adminResourceColActions: "庫存／下架",
    adminResourceDelete: "下架書目",
    adminResourceUpdateStock: "更新庫存",
    adminResourceCopiesInputAria: "總本數",
    adminResourceDeleteConfirm:
      "確定將此書目從館藏下架？公開列表將不再顯示；已借出的紀錄仍可歸還。",
    adminResourceDeleted: "書目已下架。",
    adminResourceStockUpdated: "總本數已更新。",
    adminResourceStockTooLow: "總本數不可小於目前借出中的數量。",
    adminResourceStockInvalid: "請輸入至少為 1 的整數總本數。",
    borrowResourceUnavailable: "此書已下架或無法借閱。",
    resourceSearchTitlePlaceholder: "依書名篩選",
    resourceSearchAuthorPlaceholder: "依作者篩選",
    resourceSearchTypeAll: "全部類型",
    usersNone: "查無使用者。",
    usersColId: "系統編號",
    usersColIdCard: "身份證字號",
    usersColRole: "角色",
    usersColStatus: "狀態",
    adminUserStatusOpt0: "0 — 停用",
    adminUserStatusOpt1: "1 — 啟用",
    adminUserTableSaved: "已儲存。",
    adminLastAdminProtect: "無法撤銷最後一位管理員。",
    featuredPrev: "上一本精選書籍",
    featuredNext: "下一本精選書籍",
    camOpen: "正在啟動相機...",
    isbnCode: "ISBN 碼:",
    scanSuccessful: "掃描成功！ISBN: ",
    scanError: "錯誤: ",
    camError: "無法停止相機",
    scannerBtn: "打開掃描器",
    scannerFab: "掃描",
    scannerCloseFab: "關閉",
    scannerDismissBlocked: "開啟相機後，請先成功掃描 ISBN，再關閉掃描視窗。",
    scantitle: "掃描ISBN條碼以快速查閱書籍資訊",
    camStartBtn: "開啟相機掃描 ISBN",
    camStopBtn: "關閉相機",
    scanResult: "尚未掃描",
    homeSearchIsbnFallbackHint: "館藏中沒有此 ISBN 的書目，已用條碼在列表中篩選。",

    scanDescription: "掃描ISBN條碼以快速執行借閱或還書。",
    camOpen1: "正在啟動相機...",
    isbnCode1: "ISBN 碼:",
    scanSuccessful1: "掃描成功！ISBN: ",
    scanError1: "錯誤: ",
    camError1: "無法停止相機",
    scannerBtn1: "打開掃描器",
    scannerBtn2: "關閉掃描器",
    scantitle1: "請確保相機對準條碼",
    camStartBtn1: "開啟相機掃描 ISBN",
    camStopBtn1: "關閉相機",
    searching: "正在查詢書籍: ",
    scanResult1: "尚未掃描",
    notBorrowed: "尚未借閱",
    helpHeader: "說明中心",
    helpIntro: "本指南將幫助您使用圖書館系統。",
    helpSearch: "搜尋：在搜尋框中輸入書名。",
    helpBorrow: "借閱：點擊借閱按鈕即可借書 14 天。",
    helpReturn: "還書：請於到期日前掃描ISBN碼，並將書籍送回櫃檯。",
    helpFine: "罰款：逾期歸還將產生少額每日費用。",
    aboutHeader: "關於我們",
    aboutIntro: "以下為本系統與服務簡介。",
    aboutName: "系統名稱：數位圖書館管理員。",
    aboutVersion: "版本：1.0.4 Build 2024。",
    aboutGoal: "目標：讓城市中的每個人都能方便閱讀。",
    aboutBooks: "館藏：我們有本書供您借閱。",
    aboutDev: "開發者：由圖書館 IT 部門建置。",
    contactHeader: "聯絡資訊",
    contactIntro: "若有疑問，歡迎透過以下方式與我們聯繫。",
    contactEmail: "電子郵件：support@library.com",
    contactOffice: "辦公室：主街圖書館大樓",
    contactRoom: "房間：二樓技術套房",
    contactTime: "時間：每日上午 9 點至下午 5 點開放。",
    helpPageEyebrow: "使用說明",
    aboutPageEyebrow: "認識我們",
    contactPageEyebrow: "聯絡方式",
    contactPhone: "電話：+886-2-1234-5678（總機）"
  }
};

function t(key) {
  return (i18n[state.locale] && i18n[state.locale][key]) || i18n.en[key] || key;
}

function tf(key, vars = {}) {
  let text = t(key);
  Object.entries(vars).forEach(([k, v]) => {
    text = text.replace(`{${k}}`, String(v));
  });
  return text;
}

/** Partial mask for display only (e.g. national ID). */
function maskIdCard(raw) {
  const s = String(raw || "").trim();
  if (!s) {
    return "—";
  }
  if (s.length <= 4) {
    return "*".repeat(s.length);
  }
  const head = Math.min(3, s.length - 2);
  const tail = Math.min(2, s.length - head);
  const midLen = Math.max(0, s.length - head - tail);
  return s.slice(0, head) + "*".repeat(midLen) + s.slice(-tail);
}

/** Strip leading bracket codes such as (H852T006P) from address lines. */
function stripLeadingAddressBracketCode(raw) {
  return String(raw || "").trim().replace(/^\([A-Za-z0-9]+\)\s*/, "");
}

function normalizeIdentityCardInput(value) {
  let s = String(value || "")
    .trim()
    .replace(/[（﹙]/g, "(")
    .replace(/[）﹚]/g, ")");
  if (s.length > 0 && /^[a-z]/.test(s)) {
    s = s[0].toUpperCase() + s.slice(1);
  }
  s = s.replace(/\(([A-Za-z0-9])\)$/, (_, inner) => `(${inner.toUpperCase()})`);
  return s;
}

/** Fixed length: 1 letter + 6 digits + (1 alnum), e.g. A684321(4). */
function isValidIdentityCardFormat(raw) {
  const s = normalizeIdentityCardInput(raw);
  if (!s) {
    return false;
  }
  return /^[A-Za-z]\d{6}\([A-Za-z0-9]\)$/.test(s);
}

function getRegisterIdentityCardCombined() {
  const mainEl = document.getElementById("registerIdCardMain");
  const parenEl = document.getElementById("registerIdCardParen");
  let main = (mainEl?.value || "").trim().replace(/[()]/g, "");
  let paren = (parenEl?.value || "").trim().replace(/[()]/g, "");
  main = normalizeIdentityCardInput(main).replace(/[()]/g, "");
  paren = normalizeIdentityCardInput(paren).replace(/[()]/g, "");
  if (!main || !paren) {
    return "";
  }
  return normalizeIdentityCardInput(`${main}(${paren})`);
}

function getAdminCreateIdentityCardCombined() {
  const mainEl = document.getElementById("adminCreateIdCardMain");
  const parenEl = document.getElementById("adminCreateIdCardParen");
  let main = (mainEl?.value || "").trim().replace(/[()]/g, "");
  let paren = (parenEl?.value || "").trim().replace(/[()]/g, "");
  main = normalizeIdentityCardInput(main).replace(/[()]/g, "");
  paren = normalizeIdentityCardInput(paren).replace(/[()]/g, "");
  if (!main || !paren) {
    return "";
  }
  return normalizeIdentityCardInput(`${main}(${paren})`);
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function categoryTypeDisplayName(type) {
  const key = String(type);
  const i18nKey = `categoryType_${key}`;
  if (i18n[state.locale]?.[i18nKey]) return i18n[state.locale][i18nKey];
  if (i18n.en[i18nKey]) return i18n.en[i18nKey];
  return tf("categoryTypeFallback", { type: key });
}

/** When file_format is empty, infer PDF/TXT from file_url so Read/Download logic still works. */
function inferFileFormatFromUrl(url) {
  const path = String(url || "")
    .trim()
    .split(/[?#]/)[0]
    .toLowerCase();
  if (path.endsWith(".pdf")) return "PDF";
  if (path.endsWith(".txt")) return "TXT";
  return "";
}

function getEffectiveResourceFileFormat(book) {
  const declared = book?.file_format != null ? String(book.file_format).trim() : "";
  if (declared) return declared.toUpperCase();
  const rawUrl = book?.file_url != null ? String(book.file_url).trim() : "";
  return inferFileFormatFromUrl(rawUrl);
}

function resourceTypeDisplayName(type) {
  if (type === null || type === undefined || type === "") {
    return t("resourceDetailType_other");
  }
  const n = String(type).trim();
  if (n === "1" || n === "2" || n === "3") {
    return t(`resourceDetailType_${n}`);
  }
  return n;
}

/** When cover_url is missing — inline SVG (no network; placehold.co often blocked). */
function fallbackCover(title = "Book") {
  return svgFallbackDataUri(title);
}

/** Sample SQL uses http://example.com/... — no real file; treat as missing */
function isPlaceholderCoverUrl(url) {
  if (url == null) return true;
  const u = String(url).trim();
  if (!u) return true;
  const low = u.toLowerCase();
  if (low.includes("example.com") || low.includes("example.org")) return true;
  if (low.includes("yourcdn.com") || low.includes("changeme")) return true;
  return false;
}

function coverSrc(book) {
  const title = book?.title || "Book";
  const raw = book?.cover_url;
  if (!isPlaceholderCoverUrl(raw)) return String(raw).trim();
  return fallbackCover(title);
}

function svgEscapeForCover(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Always loads (no network) if remote cover fails */
function svgFallbackDataUri(title) {
  const t = svgEscapeForCover((title || "Book").slice(0, 28));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420"><rect fill="#edf4e6" width="300" height="420"/><rect fill="#6db527" width="300" height="5"/><text x="150" y="208" text-anchor="middle" fill="#35581f" font-family="system-ui,Segoe UI,sans-serif" font-size="13">${t}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function attachCoverImageFallback(scope) {
  if (!scope || !scope.querySelectorAll) return;
  scope.querySelectorAll("img.book-cover, img.featured-cover, img.detail-cover").forEach((img) => {
    if (img.dataset.coverFallbackBound) return;
    img.dataset.coverFallbackBound = "1";
    img.addEventListener("error", function onCoverImgError() {
      this.removeEventListener("error", onCoverImgError);
      if (String(this.src).startsWith("data:image/svg+xml")) return;
      const t = this.dataset.fallbackTitle || "Book";
      this.src = svgFallbackDataUri(t);
    });
  });
}

function getCategoryCount() {
  return new Set(state.resources.map((item) => item.type || "other")).size;
}

function renderStats() {
  const total = state.resources.length;
  const categories = getCategoryCount();
  if (el.catalogTotalStat) {
    el.catalogTotalStat.textContent = String(total);
  }
  if (el.catalogCategoryStat) {
    el.catalogCategoryStat.textContent = String(categories);
  }
  if (el.dashboardCatalogCount) {
    el.dashboardCatalogCount.textContent = String(total);
  }
  if (el.dashboardCategoryCount) {
    el.dashboardCategoryCount.textContent = String(categories);
  }
  if (el.dashboardSessionLabel) {
    el.dashboardSessionLabel.textContent = state.user ? state.user.username || "" : t("guestSession");
  }
}

/** Remove legacy borrow-panel scanner controls (cached/old HTML may still include #camStopBtn1). */
function removeLegacyDashboardScannerChrome() {
  document.getElementById("camStopBtn1")?.remove();
  document.querySelector("#isbnscanner1 .isbn-scanner__cam-actions")?.remove();
}

function applyLanguage() {
  removeLegacyDashboardScannerChrome();
  document.documentElement.lang = state.locale === "zh-TW" ? "zh-Hant" : "en";
  if (el.languageSelect) {
    el.languageSelect.value = state.locale;
  }
  const setText = (id, key) => {
    const node = document.getElementById(id);
    if (node) node.textContent = t(key);
  };
  setText("languageLabel", "language");
  setText("linkHome", "home");

  setText("linkHelp", "help");

  setText("linkAbout", "about");

  setText("linkContact", "contact");

  setText("brandTitle", "brandTitle");
  setText("brandSubtitle", "brandSubtitle");
  setText("brandBannerTagline", "brandBannerTagline");
  setText("headerAuthBtn", "loginRegister");
  setText("logoutBtn", "logout");
  setText("headerProfileBtn", "profileBtn");
  setText("goHomeBtn", "catalog");
  setText("goDashboardBtn", "dashboard");
  setText("homeSearchKicker", "librarySearch");
  setText("homeSearchBtn", "search");
  setText("collectionsKicker", "collections");
  setText("browseCategoriesTitle", "browseCategories");
  setText("resetCategoryBtn", "showAll");
  setText("featuredShelfKicker", "featuredShelf");
  setText("featuredShelfTitle", "popularNew");
  setText("catalogSummaryKicker", "catalogSummary");
  setText("catalogItemsLabel", "catalogItems");
  setText("categoriesLabel", "categories");
  setText("guestAccessLabel", "guestAccess");
  setText("guestAccessValue", "enabled");
  setText("libraryServicesKicker", "libraryServices");
  setText("serviceItem1", "service1");
  setText("serviceItem2", "service2");
  setText("serviceItem3", "service3");
  setText("serviceItem4", "service4");
  setText("catalogItemKicker", "catalogItem");
  setText("bookDetailsTitle", "bookDetails");
  setText("closeBookDetailBtn", "backHome");
  setText("memberServicesKicker", "memberServices");
  setText("memberServicesTitle", "signManage");
  setText("memberServicesDesc", "memberDesc");
  setText("memberPoint1", "memberPoint1");
  setText("memberPoint2", "memberPoint2");
  setText("memberPoint3", "memberPoint3");
  setText("authTitle", "authentication");
  setText("authLoginTabBtn", "login");
  setText("authRegisterTabBtn", "register");
  setText("loginFormTitle", "login");
  setText("registerFormTitle", "createAccount");
  setText("loginSubmitBtn", "login");
  setText("registerSubmitBtn", "register");

  const featuredPrevBtn = document.getElementById("featuredNavPrev");
  const featuredNextBtn = document.getElementById("featuredNavNext");
  if (featuredPrevBtn) featuredPrevBtn.setAttribute("aria-label", t("featuredPrev"));
  if (featuredNextBtn) featuredNextBtn.setAttribute("aria-label", t("featuredNext"));

  setText("dashControlCenterKicker", "dashControlCenter");
  setText("dashMenuTitle", "dashMenuTitle");
  setText("dashTabSummaryBtn", "dashTabSummary");
  setText("dashTabBorrowBtn", "dashTabBorrow");
  setText("dashTabUsersBtn", "dashTabUsers");
  setText("dashTabResourcesBtn", "dashTabResources");
  setText("dashOverviewKicker", "dashOverviewKicker");
  setText("dashSummaryHeading", "dashSummaryHeading");
  setText("dashStatCatalogLabel", "catalogItems");
  setText("dashStatCategoriesLabel", "categories");
  setText("dashStatSessionLabel", "dashCurrentSession");
  setText("dashCirculationKicker", "dashCirculationKicker");
  setText("dashBorrowHeading", "dashBorrowHeading");
  setText("borrowLoginHint", "borrowLoginHint");
  setText("borrowFormHeading", "borrowFormHeading");
  setText("returnFormHeading", "returnFormHeading");
  setText("borrowBookSubmitBtn", "borrowBookBtn");
  setText("returnBookSubmitBtn", "returnBookBtn");
  setText("borrowRecordsHeading", "borrowRecordsHeading");
  setText("dashAdminKicker", "dashAdminKicker");
  setText("dashUsersHeading", "dashUsersHeading");
  setText("usersAdminHint", "usersAdminHint");
  setText("toggleCreateUserByAdminBtn", "adminCreateUserOpenBtn");
  setText("createUserByAdminHeading", "createUserByAdminHeading");
  setText("lblAdminCreateLastName", "profileLastName");
  setText("lblAdminCreateFirstName", "profileFirstName");
  setText("lblAdminCreateUsername", "username");
  setText("lblAdminCreatePhone", "profilePhone");
  setText("lblAdminCreateIdCard", "profileIdCard");
  setText("lblAdminCreateEmail", "email");
  setText("lblAdminCreatePassword", "password");
  setText("lblAdminCreateRole", "adminCreateRoleLabel");
  setText("createUserByAdminSubmitBtn", "adminCreateSubmit");

  setText("text-help-eyebrow", "helpPageEyebrow");
  setText("text-help-header", "helpHeader");
  setText("text-help-intro", "helpIntro");
  setText("text-help-search", "helpSearch");
  setText("text-help-borrow", "helpBorrow");
  setText("text-help-return", "helpReturn");
  setText("text-help-fine", "helpFine");
  setText("staticCloseHelp", "backHome");

  setText("text-about-eyebrow", "aboutPageEyebrow");
  setText("text-about-header", "aboutHeader");
  setText("text-about-intro", "aboutIntro");
  setText("text-about-name", "aboutName");
  setText("text-about-version", "aboutVersion");
  setText("text-about-goal", "aboutGoal");
  setText("text-about-books", "aboutBooks");
  setText("text-about-dev", "aboutDev");
  setText("staticCloseAbout", "backHome");

  setText("text-contact-eyebrow", "contactPageEyebrow");
  setText("text-contact-header", "contactHeader");
  setText("text-contact-intro", "contactIntro");
  setText("text-contact-email", "contactEmail");
  setText("text-contact-phone", "contactPhone");
  setText("text-contact-office", "contactOffice");
  setText("text-contact-room", "contactRoom");
  setText("text-contact-time", "contactTime");
  setText("staticCloseContact", "backHome");

  const adminCreateIdHint = document.getElementById("adminCreateIdCardFormatHint");
  if (adminCreateIdHint) adminCreateIdHint.textContent = t("profileIdCardFormatHint");
  const adminCreatePhoneEl = document.getElementById("adminCreatePhone");
  if (adminCreatePhoneEl) adminCreatePhoneEl.placeholder = t("profilePhoneEightPlaceholder");
  const adminCreateRoleSel = document.getElementById("adminCreateRole");
  if (adminCreateRoleSel) {
    const roleOptKeys = { 2: "adminRoleOption2", 1: "adminRoleOption1", 0: "adminRoleOption0" };
    adminCreateRoleSel.querySelectorAll("option").forEach((o) => {
      const k = roleOptKeys[o.value];
      if (k) o.textContent = t(k);
    });
  }
  setText("updateUserStatusHeading", "updateUserStatusHeading");
  const statusHint = document.getElementById("updateUserStatusHint");
  if (statusHint) statusHint.textContent = t("updateUserStatusHint");
  setText("lblAdminIdentifier", "adminStatusKeywordLabel");
  const adminIdentInp = document.getElementById("adminIdentifier");
  if (adminIdentInp) {
    adminIdentInp.placeholder = t("adminUsersFilterPlaceholder");
    adminIdentInp.setAttribute("aria-label", t("adminStatusKeywordLabel"));
  }
  const prevBtn = document.getElementById("adminUsersPrevBtn");
  const nextBtn = document.getElementById("adminUsersNextBtn");
  if (prevBtn) prevBtn.textContent = t("adminUsersPrev");
  if (nextBtn) nextBtn.textContent = t("adminUsersNext");
  updateAdminUsersPaginationUi();
  const resPrev = document.getElementById("adminResourcesPrevBtn");
  const resNext = document.getElementById("adminResourcesNextBtn");
  if (resPrev) resPrev.textContent = t("adminUsersPrev");
  if (resNext) resNext.textContent = t("adminUsersNext");
  const lblResJump = document.getElementById("lblAdminResourcesPageJump");
  if (lblResJump) lblResJump.textContent = t("adminResourcesJumpLabel");
  setText("adminResourcesGoPageBtn", "adminResourcesGoPageBtn");
  updateAdminResourcesPaginationUi();
  setText("dashCatalogMgmtKicker", "dashCatalogMgmtKicker");
  setText("dashResourcesHeading", "dashResourcesHeading");
  setText("refreshResourcesBtn", "refreshResources");
  setText("resourceSearchSubmitBtn", "resourceSearchBtn");
  const resSearchTitle = document.getElementById("resourceSearchTitle");
  if (resSearchTitle) resSearchTitle.placeholder = t("resourceSearchTitlePlaceholder");
  const resSearchAuthor = document.getElementById("resourceSearchAuthor");
  if (resSearchAuthor) resSearchAuthor.placeholder = t("resourceSearchAuthorPlaceholder");
  const typeOptKeys = { "1": "addResourceTypeOpt1", "2": "addResourceTypeOpt2", "3": "addResourceTypeOpt3" };
  ["addResourceTypeSelect", "resourceSearchTypeSelect"].forEach((sid) => {
    const sel = document.getElementById(sid);
    if (!sel) return;
    const empty = sel.querySelector('option[value=""]');
    if (empty) {
      empty.textContent =
        sid === "resourceSearchTypeSelect" ? t("resourceSearchTypeAll") : t("addResourceTypePlaceholder");
    }
    sel.querySelectorAll("option").forEach((o) => {
      const k = typeOptKeys[o.value];
      if (k) o.textContent = t(k);
    });
  });
  setText("addResourceHeading", "addResourceHeading");
  const addResIntro = document.getElementById("addResourceIntroHint");
  if (addResIntro) addResIntro.textContent = t("addResourceIntroHint");
  setText("lblAddResTitle", "addResourceLabelTitle");
  setText("lblAddResAuthor", "addResourceLabelAuthor");
  setText("lblAddResType", "addResourceLabelType");
  const addTypeHint = document.getElementById("addResourceTypeFieldHint");
  if (addTypeHint) addTypeHint.textContent = t("addResourceTypeFieldHint");
  setText("lblAddResFileFormat", "addResourceLabelFileFormat");
  const ffHint = document.getElementById("addResourceFileFormatHint");
  if (ffHint) ffHint.textContent = t("addResourceFileFormatHint");
  setText("lblAddResCoverUrl", "addResourceLabelCoverUrl");
  const covHint = document.getElementById("addResourceCoverUrlHint");
  if (covHint) covHint.textContent = t("addResourceCoverUrlHint");
  setText("lblAddResFileUrl", "addResourceLabelFileUrl");
  const fileHint = document.getElementById("addResourceFileUrlHint");
  if (fileHint) fileHint.textContent = t("addResourceFileUrlHint");
  setText("lblAddResTotalCopies", "addResourceLabelTotalCopies");
  const totHint = document.getElementById("addResourceTotalCopiesHint");
  if (totHint) totHint.textContent = t("addResourceTotalCopiesHint");
  setText("lblAddResDescription", "addResourceLabelDescription");
  const descHint = document.getElementById("addResourceDescriptionHint");
  if (descHint) descHint.textContent = t("addResourceDescriptionHint");
  setText("addResourceSubmitBtn", "addResourceBtn");
  setText("resourceRoleHint", "resourceRoleHint");

  setText("profilePageKicker", "profilePageKicker");
  setText("profilePageTitle", "profilePageTitle");
  setText("closeProfileBtn", "profileBack");
  setText("lblProfileLastName", "profileLastName");
  setText("lblProfileFirstName", "profileFirstName");
  setText("lblProfileUsername", "profileUsername");
  setText("lblProfileEmail", "profileEmail");
  setText("lblProfilePhone", "profilePhone");
  setText("lblProfileAddress", "profileAddress");
  setText("lblProfileIdCard", "profileIdCard");
  setText("profileIdCardReadOnlyHint", "profileIdCardReadOnlyHint");
  setText("lblRegisterIdCard", "profileIdCard");
  setText("registerIdCardFormatHint", "profileIdCardFormatHint");
  setText("profileSaveBtn", "profileSave");
  setText("camOpen", "camOpen");
  setText("isbnCode", "isbnCode");
  setText("scanSuccessful", "scanSuccessful");
  setText("scanError", "scanError");
  setText("scantitle", "scantitle");
  setText("scanResult", "scanResult");
  {
    const openScan = document.getElementById("scannerBtn");
    const closeScan = document.getElementById("scannerBtn2");
    if (openScan) {
      openScan.setAttribute("aria-label", t("scannerBtn"));
      const lab = document.getElementById("scannerBtnFabLabel");
      if (lab) lab.textContent = t("scannerFab");
    }
    if (closeScan) {
      closeScan.setAttribute("aria-label", t("scannerBtn2"));
      const lab2 = document.getElementById("scannerBtn2FabLabel");
      if (lab2) lab2.textContent = t("scannerCloseFab");
    }
    const homeHdrClose = document.getElementById("homeIsbnScannerHeaderClose");
    if (homeHdrClose) homeHdrClose.setAttribute("aria-label", t("scannerBtn2"));
    const homeBackdrop = document.getElementById("homeIsbnScannerBackdrop");
    if (homeBackdrop) homeBackdrop.setAttribute("aria-label", t("scannerCloseFab"));
    updateHomeScannerDismissUI();
  }

  setText("scanDescription", "scanDescription");
  setText("camOpen1", "camOpen1");
  setText("isbnCode1", "isbnCode1");
  setText("scanSuccessful1", "scanSuccessful1");
  setText("scanError1", "scanError1");
  setText("scantitle1", "scantitle1");
  setText("scanResult1", "scanResult1");
  setText("scannerBtn2", "scannerBtn2");
  syncDashScannerToggleLabel();
  setText("notBorrowed", "notBorrowed");
  setText("searching", "searching");



  const idLine = document.getElementById("profileIdCardMaskedLine");
  const regIdMain = document.getElementById("registerIdCardMain");
  const regIdParen = document.getElementById("registerIdCardParen");
  if (regIdMain) {
    regIdMain.placeholder = t("profileIdCardMainPlaceholder");
  }
  if (regIdParen) {
    regIdParen.placeholder = t("profileIdCardParenPlaceholder");
    regIdParen.setAttribute("aria-label", t("profileIdCardParenAria"));
  }
  if (idLine && !idLine.classList.contains("hidden")) {
    if (state.profileIdCardStored) {
      idLine.textContent = tf("profileIdCardMaskedHint", {
        masked: maskIdCard(state.profileIdCardStored)
      });
    } else {
      idLine.textContent = t("profileIdCardNotOnFile");
    }
  }

  const phoneEightPh = t("profilePhoneEightPlaceholder");
  const loginEmailEl = document.getElementById("loginEmail");
  const registerLastEl = document.getElementById("registerLastName");
  const registerFirstEl = document.getElementById("registerFirstName");
  const registerUserEl = document.getElementById("registerUsername");
  const registerPhoneEl = document.getElementById("registerPhone");
  const registerEmailEl = document.getElementById("registerEmail");
  const profilePhoneEl = document.getElementById("profilePhone");
  if (loginEmailEl) {
    loginEmailEl.placeholder = t("loginEmailPlaceholder");
  }
  if (registerLastEl) {
    registerLastEl.placeholder = t("registerLastNamePlaceholder");
  }
  if (registerFirstEl) {
    registerFirstEl.placeholder = t("registerFirstNamePlaceholder");
  }
  if (registerUserEl) {
    registerUserEl.placeholder = t("username");
  }
  if (registerPhoneEl) {
    registerPhoneEl.placeholder = phoneEightPh;
  }
  if (registerEmailEl) {
    registerEmailEl.placeholder = t("email");
  }
  if (profilePhoneEl) {
    profilePhoneEl.placeholder = phoneEightPh;
  }

  const profileAddr = document.getElementById("profileAddress");
  if (profileAddr) {
    profileAddr.placeholder = t("profileAddressPlaceholder");
  }

  if (el.homeSearchInput) el.homeSearchInput.placeholder = t("searchPlaceholder");
  const loginPwd = el.loginForm?.querySelector("input[name='password']");
  const regEmail = el.registerForm?.querySelector("input[name='email']");
  const regPwd = el.registerForm?.querySelector("input[name='password']");
  if (loginPwd) loginPwd.placeholder = t("password");
  if (regEmail) regEmail.placeholder = t("email");
  if (regPwd) regPwd.placeholder = t("password");

  if (state.detailBook && el.viewBookDetail && !el.viewBookDetail.classList.contains("hidden")) {
    const rid = Number(state.detailBook.resource_id);
    const fresh = state.resources.find((r) => Number(r.resource_id) === rid);
    void openBookDetail(fresh || state.detailBook);
  }

  const readPreviewBar = document.getElementById("bookReadPreviewBar");
  if (readPreviewBar && !readPreviewBar.classList.contains("hidden") && readPreviewBar.dataset.previewMsg) {
    const previewTextEl = document.getElementById("bookReadPreviewText");
    const previewBtn = document.getElementById("bookReadPreviewLoginBtn");
    if (previewTextEl) previewTextEl.textContent = t(readPreviewBar.dataset.previewMsg);
    if (previewBtn) {
      previewBtn.textContent = t(
        readPreviewBar.dataset.previewMode === "borrow" ? "readerPreviewGoBorrow" : "readerPreviewGoLogin"
      );
    }
  }
}

function isLoggedIn() {
  return Boolean(state.user && state.token);
}

function isLibrarianOrAdmin() {
  return isLoggedIn() && [1, 2].includes(Number(state.user.role));
}

function isAdmin() {
  return isLoggedIn() && Number(state.user.role) === 2;
}

function setActiveNav(viewName) {
  [el.goHomeBtn, el.goDashboardBtn].forEach((button) => {
    button.classList.remove("active");
  });

  if (viewName === "auth" || viewName === "profile") {
    return;
  }

  if (viewName === "book-detail") {
    el.goHomeBtn.classList.add("active");
    return;
  }

  if (viewName === "dashboard") {
    el.goDashboardBtn.classList.add("active");
    return;
  }

  el.goHomeBtn.classList.add("active");
}

function setDashboardTab(tabName) {
  if (tabName === "users" && !isAdmin()) {
    tabName = "summary";
  }
  if (tabName === "resources" && !isAdmin()) {
    tabName = "summary";
  }
  const tabs = {
    summary: { btn: el.dashTabSummaryBtn, panel: el.dashPanelSummary },
    borrow: { btn: el.dashTabBorrowBtn, panel: el.dashPanelBorrow },
    users: { btn: el.dashTabUsersBtn, panel: el.dashPanelUsers },
    resources: { btn: el.dashTabResourcesBtn, panel: el.dashPanelResources }
  };

  Object.values(tabs).forEach(({ btn, panel }) => {
    btn.classList.remove("active");
    panel.classList.add("hidden");
  });

  const current = tabs[tabName] || tabs.summary;
  current.btn.classList.add("active");
  current.panel.classList.remove("hidden");
  if (tabName === "borrow") {
    void loadMyBorrowRecordsPanel();
  }
  if (tabName === "users" && isAdmin()) {
    const kw = document.getElementById("adminIdentifier");
    if (kw) {
      adminUsersSearchQ = String(kw.value || "").trim();
    }
    void loadAdminUsersPage(adminUsersPage);
  }
}

function applyDashboardPermissions() {
  const loggedIn = isLoggedIn();
  const admin = isAdmin();

  if (loggedIn) {
    el.dashboardAccessHint.textContent = admin ? t("dashAccessAdmin") : t("dashAccessMember");
  } else {
    el.dashboardAccessHint.textContent = t("dashAccessGuest");
  }

  if (el.borrowActions) {
    el.borrowActions.classList.toggle("hidden", !loggedIn);
  }
  el.borrowLoginHint.classList.toggle("hidden", loggedIn);
  if (!loggedIn) {
    setBorrowOutputPlain("");
  } else if (
    el.dashPanelBorrow &&
    !el.dashPanelBorrow.classList.contains("hidden") &&
    el.dashTabBorrowBtn?.classList.contains("active")
  ) {
    void loadMyBorrowRecordsPanel();
  }

  el.dashTabUsersBtn.classList.toggle("hidden", !admin);
  el.dashPanelUsers.classList.toggle("hidden", !admin);
  el.usersAdminHint.classList.toggle("hidden", admin);

  el.dashTabResourcesBtn.classList.toggle("hidden", !admin);
  if (!admin && el.dashPanelResources && !el.dashPanelResources.classList.contains("hidden")) {
    setDashboardTab("summary");
  }
}

function syncResetCategoryButtonState() {
  if (!el.resetCategoryBtn) return;
  const showAllSelected = state.selectedCategory === "";
  el.resetCategoryBtn.classList.toggle("active", showAllSelected);
}

function getVisibleResources() {
  return state.resources.filter((r) => {
    const rType = String(r.type ?? "other");
    const categoryMatch = !state.selectedCategory
      || rType.toLowerCase() === state.selectedCategory.toLowerCase();
    const query = state.homeQuery.trim().toLowerCase();
    const searchMatch = !query
      || (r.title || "").toLowerCase().includes(query)
      || (r.author || "").toLowerCase().includes(query)
      || (r.description || "").toLowerCase().includes(query);
    return categoryMatch && searchMatch;
  });
}

function renderHomeCategories() {
  try {
    if (state.catalogError) {
      el.homeCategoryList.innerHTML = "<p class='hint'>Categories are temporarily unavailable while the catalog data is loading.</p>";
      return;
    }

    const counts = state.resources.reduce((acc, item) => {
      const key = item.type != null && item.type !== "" ? String(item.type) : "other";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

    const entries = Object.entries(counts);
    if (!entries.length) {
      el.homeCategoryList.innerHTML = "<p class='hint'>No categories yet. Categories will appear after books are added.</p>";
      return;
    }

    el.homeCategoryList.innerHTML = entries.map(([type, count]) => {
      const name = categoryTypeDisplayName(type);
      const countLabel = tf("categoryBooksCount", { count });
      const active = state.selectedCategory === type ? "active" : "";
      return `
    <button type="button" data-category="${escapeAttr(type)}" class="category-chip ${active}" title="${escapeAttr(name)} · ${escapeAttr(countLabel)}">
      <span class="category-chip-name">${name}</span>
      <span class="category-chip-count">${countLabel}</span>
    </button>
  `;
    }).join("");

    el.homeCategoryList.querySelectorAll("[data-category]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedCategory = btn.dataset.category || "";
        renderHomeCategories();
        renderHomeBooks();
      });
    });
  } finally {
    syncResetCategoryButtonState();
  }
}

let featuredCarouselTimer = null;
let featuredCarouselIndex = 0;
const FEATURED_CAROUSEL_MS = 5000;
const FEATURED_CAROUSEL_MAX = 15;

function stopFeaturedCarousel() {
  if (featuredCarouselTimer) {
    clearInterval(featuredCarouselTimer);
    featuredCarouselTimer = null;
  }
}

function goFeaturedStep(root, delta) {
  const batch = root.querySelectorAll(".featured-slide[data-book-id]");
  if (batch.length < 2) return;
  if (featuredCarouselIndex >= batch.length) featuredCarouselIndex = 0;
  batch[featuredCarouselIndex].classList.remove("is-active");
  batch[featuredCarouselIndex].setAttribute("aria-hidden", "true");
  featuredCarouselIndex = (featuredCarouselIndex + delta + batch.length) % batch.length;
  batch[featuredCarouselIndex].classList.add("is-active");
  batch[featuredCarouselIndex].setAttribute("aria-hidden", "false");
}

function restartFeaturedCarouselAutoplay(root) {
  if (!root?.classList.contains("featured-carousel")) return;
  if (el.viewHome?.classList.contains("hidden")) return;
  const slides = root.querySelectorAll(".featured-slide[data-book-id]");
  if (slides.length < 2) return;
  stopFeaturedCarousel();
  featuredCarouselTimer = setInterval(() => {
    goFeaturedStep(root, 1);
  }, FEATURED_CAROUSEL_MS);
}

function startFeaturedCarousel() {
  // Always clear any existing timer first. Previously, early `return`s skipped
  // `stopFeaturedCarousel()`, so leaving/returning home could stack multiple
  // intervals and leave several slides with `is-active` (overlapping text).
  stopFeaturedCarousel();

  const root = el.homeFeaturedBanner;
  if (!root?.classList.contains("featured-carousel")) return;
  if (el.viewHome?.classList.contains("hidden")) return;
  const slides = root.querySelectorAll(".featured-slide[data-book-id]");
  if (slides.length < 2) return;

  featuredCarouselIndex = 0;
  slides.forEach((slide, i) => {
    slide.classList.toggle("is-active", i === 0);
    slide.setAttribute("aria-hidden", i === 0 ? "false" : "true");
  });

  featuredCarouselTimer = setInterval(() => {
    const batch = root.querySelectorAll(".featured-slide[data-book-id]");
    if (batch.length < 2) {
      stopFeaturedCarousel();
      return;
    }
    goFeaturedStep(root, 1);
  }, FEATURED_CAROUSEL_MS);
}

function getFeaturedCarouselPool() {
  let pool = getVisibleResources();
  if (!pool.length) pool = state.resources.slice();
  return pool.slice(0, FEATURED_CAROUSEL_MAX);
}

function featuredBookColumnsHTML(book) {
  const available = Math.max(0, Number(book.total_copies || 0) - Number(book.borrowed_count || 0));
  return `
    <div class="featured-copy">
      <p class="section-kicker">Featured Collection</p>
      <h3>${book.title || "Untitled"}</h3>
      <p>${book.description || "Explore this title from the library collection. Open the item to view full details and availability."}</p>
      <div class="featured-meta">
        <span class="featured-badge">Author: ${book.author || "Unknown"}</span>
        <span class="featured-badge">Type: ${book.type || "uncategorized"}</span>
        <span class="featured-badge">Available: ${available}</span>
      </div>
    </div>
    <div class="featured-cover-wrap">
      <img class="featured-cover" src="${coverSrc(book)}" data-fallback-title="${escapeAttr(book.title || "Book")}" alt="${escapeAttr(book.title || "Book cover")}" />
    </div>
  `;
}

function renderFeaturedBanner() {
  stopFeaturedCarousel();
  el.homeFeaturedBanner.classList.remove("featured-carousel");

  if (state.catalogError) {
    el.homeFeaturedBanner.innerHTML = `
      <div class="featured-copy">
        <p class="section-kicker">Featured Collection</p>
        <h3>Catalog temporarily unavailable</h3>
        <p>Please check the backend or database connection, then refresh the catalog.</p>
      </div>
      <div class="featured-cover-wrap"></div>
    `;
    return;
  }

  const pool = getFeaturedCarouselPool();

  if (!pool.length) {
    el.homeFeaturedBanner.innerHTML = `
      <div class="featured-copy">
        <p class="section-kicker">Featured Collection</p>
        <h3>Build your digital shelf</h3>
        <p>Add books to the catalog and they will appear here as featured library items.</p>
        <div class="featured-meta">
          <span class="featured-badge">Guest browsing enabled</span>
          <span class="featured-badge">Book detail page ready</span>
        </div>
      </div>
      <div class="featured-cover-wrap">
        <img class="featured-cover" src="${fallbackCover("Library Catalog")}" data-fallback-title="${escapeAttr("Library Catalog")}" alt="Library catalog cover" />
      </div>
    `;
    attachCoverImageFallback(el.homeFeaturedBanner);
    return;
  }

  if (pool.length === 1) {
    const book = pool[0];
    el.homeFeaturedBanner.innerHTML = `
      <div class="featured-slide featured-slide--static is-active" data-book-id="${escapeAttr(String(book.resource_id))}" aria-hidden="false">
        ${featuredBookColumnsHTML(book)}
      </div>
    `;
    attachCoverImageFallback(el.homeFeaturedBanner);
    return;
  }

  el.homeFeaturedBanner.classList.add("featured-carousel");
  el.homeFeaturedBanner.innerHTML = `
    <div class="featured-slides">
      ${pool
      .map(
        (book, i) => `
        <div class="featured-slide ${i === 0 ? "is-active" : ""}" data-book-id="${escapeAttr(String(book.resource_id))}" aria-hidden="${i === 0 ? "false" : "true"}" role="group">
          ${featuredBookColumnsHTML(book)}
        </div>
      `
      )
      .join("")}
    </div>
    <button type="button" id="featuredNavPrev" class="featured-nav featured-nav-prev" aria-label="${escapeAttr(t("featuredPrev"))}">
      <span class="featured-nav-icon" aria-hidden="true">‹</span>
    </button>
    <button type="button" id="featuredNavNext" class="featured-nav featured-nav-next" aria-label="${escapeAttr(t("featuredNext"))}">
      <span class="featured-nav-icon" aria-hidden="true">›</span>
    </button>
  `;
  attachCoverImageFallback(el.homeFeaturedBanner);
  if (!el.viewHome.classList.contains("hidden")) {
    startFeaturedCarousel();
  }
}

function renderHomeBooks() {
  if (state.catalogError) {
    el.homeBookGrid.innerHTML = "<p class='hint'>Catalog is currently unavailable. Please check the backend/database connection and try again.</p>";
    return;
  }

  const items = getVisibleResources();
  const hasAnyBooks = state.resources.length > 0;
  if (!items.length) {
    el.homeBookGrid.innerHTML = hasAnyBooks
      ? "<p class='hint'>No books found in this category.</p>"
      : "<p class='hint'>No books available yet. Add resources from dashboard/admin area to populate the homepage catalog.</p>";
    return;
  }

  el.homeBookGrid.innerHTML = items.map((book) => `
    <article class="book-card" data-book-id="${book.resource_id}">
      <img class="book-cover" src="${coverSrc(book)}" data-fallback-title="${escapeAttr(book.title || "Book")}" alt="${escapeAttr(book.title || "Book cover")}" />
      <div class="book-meta">
        <h4 class="book-title">${book.title || "Untitled"}</h4>
        <p class="book-author">${book.author || "Unknown author"}</p>
        <p class="book-type">${book.type || "uncategorized"}</p>
      </div>
    </article>
  `).join("");

  attachCoverImageFallback(el.homeBookGrid);

  el.homeBookGrid.querySelectorAll("[data-book-id]").forEach((node) => {
    node.addEventListener("click", () => {
      const id = Number(node.getAttribute("data-book-id"));
      const target = state.resources.find((b) => Number(b.resource_id) === id);
      if (target) {
        void openBookDetail(target);
      }
    });
  });
}

function renderHomeCatalog() {
  renderFeaturedBanner();
  renderHomeCategories();
  renderHomeBooks();
}

function switchAuthPanel(panelName) {
  if (panelName === "register") {
    el.loginForm.classList.add("hidden");
    el.registerForm.classList.remove("hidden");
    return;
  }
  el.registerForm.classList.add("hidden");
  el.loginForm.classList.remove("hidden");
}

function switchView(viewName) {
  el.viewHome.classList.add("hidden");
  el.viewAuth.classList.add("hidden");
  el.viewDashboard.classList.add("hidden");
  el.viewBookDetail.classList.add("hidden");
  if (el.viewProfile) {
    el.viewProfile.classList.add("hidden");
  }

  if (viewName === "auth") {
    stopFeaturedCarousel();
    el.viewAuth.classList.remove("hidden");
    return;
  }
  if (viewName === "profile" && el.viewProfile) {
    stopFeaturedCarousel();
    el.viewProfile.classList.remove("hidden");
    setActiveNav("profile");
    return;
  }
  if (viewName === "dashboard") {
    stopFeaturedCarousel();
    el.viewDashboard.classList.remove("hidden");
    return;
  }
  if (viewName === "book-detail") {
    stopFeaturedCarousel();
    el.viewBookDetail.classList.remove("hidden");
    setActiveNav("home");
    return;
  }
  el.viewHome.classList.remove("hidden");
  setActiveNav(viewName);
  startFeaturedCarousel();
}

async function openBookDetail(book) {
  if (!book) {
    return;
  }
  const rid = Number(book.resource_id);
  let merged = { ...book };
  if (Number.isFinite(rid)) {
    try {
      const fresh = await request(`/api/resources/${rid}`);
      merged = { ...book, ...fresh };
    } catch {
      /* use list row only */
    }
  }
  state.detailBook = merged;

  const availableRaw = Number(merged.total_copies || 0) - Number(merged.borrowed_count || 0);
  const available = availableRaw < 0 ? 0 : availableRaw;
  const loggedIn = isLoggedIn();

  let borrowPanel = "";
  if (!loggedIn) {
    borrowPanel = `
    <div id="detailBorrowPanel" class="detail-borrow-panel">
      <h4 class="detail-borrow-heading">${t("detailBorrowSection")}</h4>
      <p class="hint">${t("detailBorrowLoginHint")}</p>
      <button type="button" id="detailGoLoginBtn" class="btn primary">${t("detailGoLogin")}</button>
    </div>`;
  } else if (available <= 0) {
    borrowPanel = `
    <div id="detailBorrowPanel" class="detail-borrow-panel">
      <h4 class="detail-borrow-heading">${t("detailBorrowSection")}</h4>
      <p class="hint">${t("detailNoCopies")}</p>
    </div>`;
  } else {
    borrowPanel = `
    <div id="detailBorrowPanel" class="detail-borrow-panel">
      <h4 class="detail-borrow-heading">${t("detailBorrowSection")}</h4>
      <div class="detail-borrow-actions">
        <label class="detail-borrow-days">${t("detailBorrowDaysLabel")}
          <input type="number" id="detailDaysInput" min="1" max="90" value="14" />
        </label>
        <button type="button" id="detailBorrowBtn" class="btn primary">${t("detailBorrowThisBook")}</button>
      </div>
    </div>`;
  }

  const rawFile = merged.file_url != null ? String(merged.file_url).trim() : "";
  const hasFileLink = rawFile.length > 0 && Number.isFinite(rid);
  const fileIsPlaceholder = rawFile && isPlaceholderCoverUrl(rawFile);
  const fmtDeclared = merged.file_format != null ? String(merged.file_format).trim() : "";
  let fmtUpper = getEffectiveResourceFileFormat(merged);
  if (fmtUpper === "TEXT") fmtUpper = "TXT";
  const isTxt = fmtUpper === "TXT";
  const isPdf = fmtUpper === "PDF";
  const fmtDisplay = fmtDeclared || fmtUpper || "";
  const ebookFormatRow = hasFileLink
    ? `<p><strong>${t("detailEbookLabel")}:</strong> ${fmtDisplay ? escapeAttr(fmtDisplay) : "—"}</p>`
    : "";
  const ebookNonInlineNote =
    hasFileLink && !isTxt && !isPdf
      ? `<p class="hint detail-ebook-format-note">${escapeHtml(t("detailEbookNonInlineFormats"))}</p>`
      : "";
  const ebookPlaceholderHint = hasFileLink && fileIsPlaceholder
    ? `<p class="hint detail-ebook-warn">${escapeHtml(t("detailEbookPlaceholderWarn"))}</p>`
    : "";
  const activeBorrow = merged.user_active_borrow === true;
  let ebookActions = "";
  if (hasFileLink) {
    if (isTxt || isPdf) {
      if (!loggedIn) {
        ebookActions = `<div class="detail-ebook-actions">
        <button type="button" class="btn primary" id="detailReadNowBtn">${t("detailReadNow")}</button>
        <p class="hint detail-ebook-guest-hint">${escapeHtml(t("detailEbookGuestHint"))}</p>
      </div>`;
      } else if (activeBorrow) {
        ebookActions = `<div class="detail-ebook-actions">
        <button type="button" class="btn primary" id="detailReadNowBtn">${t("detailReadNow")}</button>
        <button type="button" class="btn ghost" id="detailDownloadBtn">${t("detailDownloadFile")}</button>
      </div>`;
      } else {
        ebookActions = `<div class="detail-ebook-actions">
        <button type="button" class="btn primary" id="detailReadNowBtn">${t("detailReadNow")}</button>
        <p class="hint detail-ebook-guest-hint">${escapeHtml(t("detailEbookBorrowHint"))}</p>
      </div>`;
      }
    } else if (loggedIn && activeBorrow) {
      ebookActions = `<div class="detail-ebook-actions">
        <button type="button" class="btn ghost" id="detailDownloadBtn">${t("detailDownloadFile")}</button>
      </div>`;
    } else if (loggedIn) {
      ebookActions = `<div class="detail-ebook-actions">
        <p class="hint detail-ebook-guest-hint">${escapeHtml(t("detailEbookBorrowHint"))}</p>
      </div>`;
    } else {
      ebookActions = `<div class="detail-ebook-actions">
        <p class="hint detail-ebook-guest-hint">${escapeHtml(t("detailEbookGuestHint"))}</p>
      </div>`;
    }
  }

  el.bookDetailContent.innerHTML = `
    <div class="detail-layout">
      <img class="detail-cover" src="${coverSrc(merged)}" data-fallback-title="${escapeAttr(merged.title || "Book")}" alt="${escapeAttr(merged.title || "Book cover")}" />
      <div class="detail-meta">
        <h3>${merged.title || "Untitled"}</h3>
        <p><strong>${t("detailMetaAuthor")}:</strong> ${merged.author || "—"}</p>
        <p><strong>${t("detailMetaCategory")}:</strong> ${escapeHtml(resourceTypeDisplayName(merged.type))}</p>
        <p><strong>${t("detailMetaTotalCopies")}:</strong> ${merged.total_copies ?? 0}</p>
        <p><strong>${t("detailMetaAvailable")}:</strong> ${available}</p>
        <p><strong>${t("detailMetaDescription")}:</strong> ${merged.description ? escapeHtml(String(merged.description)) : escapeHtml(t("detailMetaNoDescription"))}</p>
        ${ebookFormatRow}
        ${ebookNonInlineNote}
        ${ebookPlaceholderHint}
        ${ebookActions}
      </div>
    </div>
    ${borrowPanel}
  `;
  attachCoverImageFallback(el.bookDetailContent);
  el.bookDetailContent.querySelector("#detailReadNowBtn")?.addEventListener("click", () => {
    openInlineReader(state.detailBook);
  });
  el.bookDetailContent.querySelector("#detailDownloadBtn")?.addEventListener("click", detailResourceDownload);
  switchView("book-detail");
}

async function detailResourceDownload() {
  const book = state.detailBook;
  if (!book || !state.token) {
    showNotice(t("detailEbookGuestHint"), "info");
    return;
  }
  const rid = Number(book.resource_id);
  if (!Number.isFinite(rid)) {
    return;
  }
  try {
    const res = await fetch(apiUrl(`/api/resources/${rid}/file-download`), {
      headers: { Authorization: `Bearer ${state.token}` }
    });
    const blob = await res.blob();
    if (!res.ok) {
      let msg = await blob.text();
      try {
        const j = JSON.parse(msg);
        if (j && j.error) msg = j.error;
      } catch {
        /* plain text */
      }
      throw new Error(msg || res.statusText);
    }
    const cd = res.headers.get("Content-Disposition") || "";
    let filename = "download";
    const m = /filename\*=UTF-8''([^;\s]+)/i.exec(cd);
    if (m) {
      filename = decodeURIComponent(m[1]);
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("detailReaderLoadFail")), "error");
  }
}

async function submitDetailBorrow(borrowBtn) {
  if (!isLoggedIn() || !state.detailBook) {
    showNotice(t("borrowLoginHint"), "info");
    return;
  }
  const resourceId = Number(state.detailBook.resource_id);
  if (!Number.isFinite(resourceId)) {
    showNotice(t("detailBorrowFail"), "error");
    return;
  }
  const daysInput = el.bookDetailContent.querySelector("#detailDaysInput");
  let days = 14;
  if (daysInput) {
    const n = Number(daysInput.value);
    days = Number.isFinite(n) && n >= 1 ? Math.min(90, Math.floor(n)) : 14;
  }
  const title =
    String(state.detailBook.title || "")
      .trim() || t("detailBorrowConfirmUntitled");
  if (!confirm(tf("detailBorrowConfirmMessage", { title, days }))) {
    return;
  }
  borrowBtn.disabled = true;
  try {
    const result = await request("/api/borrow/borrow", {
      method: "POST",
      body: JSON.stringify({ resource_id: resourceId, days_to_due: days })
    });
    const localeTag = state.locale === "zh-TW" ? "zh-TW" : "en-US";
    const dueStr = result.due_time ? new Date(result.due_time).toLocaleString(localeTag) : "";
    showNotice(dueStr ? tf("detailBorrowSuccess", { due: dueStr }) : t("detailBorrowSuccessShort"), "success");
    await loadCatalog();
    const updated = state.resources.find((r) => Number(r.resource_id) === resourceId);
    if (updated) {
      await openBookDetail(updated);
    }
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("detailBorrowFail")), "error");
  } finally {
    borrowBtn.disabled = false;
  }
}

function renderSession() {
  if (state.user) {
    el.sessionStatus.textContent = tf("loggedInAs", {
      name: state.user.username || "",
      role: state.user.role
    });
    el.logoutBtn.disabled = false;
    el.headerAuthBtn.classList.add("hidden");
    if (el.headerProfileBtn) {
      el.headerProfileBtn.classList.remove("hidden");
    }
  } else {
    el.sessionStatus.textContent = t("notLoggedIn");
    el.logoutBtn.disabled = true;
    el.headerAuthBtn.classList.remove("hidden");
    if (el.headerProfileBtn) {
      el.headerProfileBtn.classList.add("hidden");
    }
  }
  applyDashboardPermissions();
  renderStats();
}

function setSession(user, token) {
  state.user = user;
  state.token = token;
  state.profileIdCardStored = normalizeIdentityCardInput(user?.id_card_number || "");
  localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("token", token);
  renderSession();
}

function clearSession() {
  state.user = null;
  state.token = "";
  state.profileIdCardStored = "";
  adminUsersPage = 1;
  lastAdminUsersPayload = null;
  adminUsersSearchQ = "";
  clearTimeout(adminUsersKeywordDebounce);
  adminUsersKeywordDebounce = null;
  const adminIdentClear = document.getElementById("adminIdentifier");
  if (adminIdentClear) adminIdentClear.value = "";
  document.getElementById("createUserByAdminForm")?.reset();
  document.getElementById("createUserByAdminPanel")?.classList.add("hidden");
  document.getElementById("toggleCreateUserByAdminBtn")?.setAttribute("aria-expanded", "false");
  localStorage.removeItem("user");
  localStorage.removeItem("token");
  renderSession();
  if (el.viewProfile && !el.viewProfile.classList.contains("hidden")) {
    switchView("home");
  }
}

async function loadProfileForm() {
  if (!isLoggedIn() || !el.profileForm) {
    return;
  }
  try {
    const me = await request("/api/auth/me");
    const setVal = (id, v) => {
      const node = document.getElementById(id);
      if (node) node.value = v ?? "";
    };
    setVal("profileLastName", me.last_name);
    setVal("profileFirstName", me.first_name);
    setVal("profileUsername", me.username);
    setVal("profileEmail", me.email);
    {
      const pp = document.getElementById("profilePhone");
      if (pp) {
        const digits = String(me.phone ?? me.mobile_phone ?? "").replace(/\D/g, "").slice(0, 8);
        pp.value = digits;
      }
    }
    setVal("profileAddress", stripLeadingAddressBracketCode(me.residential_address));

    const idLine = document.getElementById("profileIdCardMaskedLine");
    const idRoHint = document.getElementById("profileIdCardReadOnlyHint");
    const stored = normalizeIdentityCardInput(me.id_card_number || "");
    state.profileIdCardStored = stored;
    if (idRoHint) {
      idRoHint.textContent = t("profileIdCardReadOnlyHint");
    }
    if (idLine) {
      if (stored) {
        idLine.textContent = tf("profileIdCardMaskedHint", { masked: maskIdCard(stored) });
      } else {
        idLine.textContent = t("profileIdCardNotOnFile");
      }
      idLine.classList.remove("hidden");
    }

    state.user = { ...state.user, ...me };
    localStorage.setItem("user", JSON.stringify(state.user));
    renderSession();
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("profileLoadFail")), "error");
    switchView("home");
  }
}

function print(target, data) {
  target.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
}

function borrowOutputLocaleTag() {
  return state.locale === "zh-TW" ? "zh-TW" : "en-US";
}

function formatBorrowDateTime(iso) {
  if (iso == null || iso === "") {
    return "—";
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return String(iso);
  }
  return d.toLocaleString(borrowOutputLocaleTag());
}

function borrowStatusLabel(status) {
  const s = Number(status);
  if (s === 1) return t("borrowStatusOut");
  if (s === 2) return t("borrowStatusReturned");
  return String(status ?? "—");
}

function setBorrowOutputPlain(message) {
  if (!el.borrowOutput) return;
  el.borrowOutput.textContent = String(message || "");
}

function setBorrowOutputHtml(html) {
  if (!el.borrowOutput) return;
  el.borrowOutput.innerHTML = html;
}

async function loadMyBorrowRecordsPanel() {
  if (!el.borrowOutput) return;
  if (!isLoggedIn()) {
    setBorrowOutputPlain("");
    return;
  }
  try {
    const adminView = isAdmin();
    const endpoint = adminView ? "/api/borrow/all-borrows" : "/api/borrow/my-borrows";
    const result = await request(endpoint);
    const headingEl = document.getElementById("borrowRecordsHeading");
    if (headingEl) {
      headingEl.textContent = adminView ? t("borrowRecordsHeadingAdmin") : t("borrowRecordsHeading");
    }
    setBorrowOutputHtml(
      renderMyBorrowsPanel(result, { includeUserColumn: adminView, allowReturn: !adminView })
    );
  } catch (err) {
    setBorrowOutputPlain(toFriendlyMessage(err.message, t("borrowHistoryLoadFail")));
  }
}

function borrowUserLabel(rec) {
  const uid = rec?.user_id != null ? String(rec.user_id) : "";
  const userName = displayUserName(rec);
  if (uid && userName) return `${uid} · ${userName}`;
  if (uid) return uid;
  if (userName) return userName;
  if (rec?.username) return String(rec.username);
  return "—";
}

function renderBorrowDataRow(rec, variant, options = {}) {
  const includeUserColumn = options.includeUserColumn === true;
  const allowReturn = options.allowReturn !== false;
  const isCurrent = variant === "current";
  const title = rec.title != null ? escapeHtml(String(rec.title)) : "—";
  const c0 = escapeHtml(String(rec.borrow_id ?? "—"));
  const cUser = escapeHtml(borrowUserLabel(rec));
  const c1 = escapeHtml(String(rec.resource_id ?? "—"));
  const c2 = title;
  const c3 = escapeHtml(formatBorrowDateTime(rec.borrow_time));
  const c4 = escapeHtml(formatBorrowDateTime(rec.due_time));
  const prefixCells = includeUserColumn ? `<td>${c0}</td><td>${cUser}</td>` : `<td>${c0}</td>`;
  if (isCurrent) {
    const daysLeft =
      rec.days_left != null && Number.isFinite(Number(rec.days_left))
        ? String(Math.ceil(Number(rec.days_left)))
        : "—";
    const c5 = escapeHtml(daysLeft);
    const statusText = escapeHtml(borrowStatusLabel(rec.status));
    const bid = Number(rec.borrow_id);
    const returnBtn =
      allowReturn && Number.isFinite(bid) && bid > 0
        ? `<button type="button" class="btn btn-sm ghost borrow-row-return-btn" data-borrow-return="${String(
          Math.floor(bid)
        )}">${escapeHtml(t("borrowReturnRowBtn"))}</button>`
        : "";
    const c6 = `<span class="borrow-status-with-action">${statusText}${returnBtn ? " " : ""
      }${returnBtn}</span>`;
    return `<tr>${prefixCells}<td>${c1}</td><td>${c2}</td><td>${c3}</td><td>${c4}</td><td>${c5}</td><td>${c6}</td></tr>`;
  }
  const c5h = escapeHtml(formatBorrowDateTime(rec.return_time));
  const c6h = escapeHtml(rec.fine != null ? String(rec.fine) : "—");
  const c7h = escapeHtml(borrowStatusLabel(rec.status));
  return `<tr>${prefixCells}<td>${c1}</td><td>${c2}</td><td>${c3}</td><td>${c4}</td><td>${c5h}</td><td>${c6h}</td><td>${c7h}</td></tr>`;
}

function renderBorrowRecordsTable(records, variant, options = {}) {
  const includeUserColumn = options.includeUserColumn === true;
  const isCurrent = variant === "current";
  const headerKeysBase = isCurrent
    ? [
      "borrowColBorrowId",
      "borrowColResourceId",
      "borrowColTitle",
      "borrowColBorrowedAt",
      "borrowColDueAt",
      "borrowColDaysLeft",
      "borrowColStatus"
    ]
    : [
      "borrowColBorrowId",
      "borrowColResourceId",
      "borrowColTitle",
      "borrowColBorrowedAt",
      "borrowColDueAt",
      "borrowColReturnedAt",
      "borrowColFine",
      "borrowColStatus"
    ];
  const headerKeys = includeUserColumn
    ? [
      "borrowColBorrowId",
      "borrowColUser",
      ...headerKeysBase.slice(1)
    ]
    : headerKeysBase;
  const thead = `<thead><tr>${headerKeys
    .map((k) => `<th scope="col">${escapeHtml(t(k))}</th>`)
    .join("")}</tr></thead>`;
  let tbody;
  if (!Array.isArray(records) || records.length === 0) {
    tbody = `<tbody><tr><td colspan="${headerKeys.length}" class="borrow-empty-cell">${escapeHtml(
      t("borrowEmptyList")
    )}</td></tr></tbody>`;
  } else {
    tbody = `<tbody>${records.map((rec) => renderBorrowDataRow(rec, variant, options)).join("")}</tbody>`;
  }
  return `<div class="borrow-records-table-wrap"><table class="borrow-records-table">${thead}${tbody}</table></div>`;
}

function renderMyBorrowsPanel(data, options = {}) {
  const current = Array.isArray(data?.current) ? data.current : [];
  const history = Array.isArray(data?.history) ? data.history : [];
  return `
    <h4 class="borrow-output-section-title">${escapeHtml(t("borrowSectionCurrent"))}</h4>
    ${renderBorrowRecordsTable(current, "current", options)}
    <h4 class="borrow-output-section-title">${escapeHtml(t("borrowSectionHistory"))}</h4>
    ${renderBorrowRecordsTable(history, "history", options)}
  `;
}

function showNotice(message, type = "info") {
  if (!el.globalNotice) {
    return;
  }
  const noticeTypeClass =
    type === "success" ? "notice-success" : type === "error" ? "notice-error" : "notice-info";
  el.globalNotice.className = `global-notice ${noticeTypeClass}`;
  el.globalNotice.textContent = message;
  el.globalNotice.classList.remove("hidden");

  if (state.noticeTimer) {
    clearTimeout(state.noticeTimer);
  }
  state.noticeTimer = setTimeout(() => {
    el.globalNotice.classList.add("hidden");
  }, 2600);
}

function toFriendlyMessage(rawMessage, fallback = "發生未預期錯誤，請稍後再試。") {
  const msg = String(rawMessage || "").trim();
  if (!msg) {
    return fallback;
  }

  const lower = msg.toLowerCase();
  if (lower.includes("econnrefused") || lower.includes("database connection failed")) {
    return t("dbConn");
  }
  if (lower.includes("password authentication failed")) {
    return t("dbAuth");
  }
  if (lower.includes("email already registered")) {
    return t("emailExists");
  }
  if (lower.includes("national id already registered")) {
    return t("registerIdCardExists");
  }
  if (lower.includes("multiple users match")) {
    return t("adminStatusAmbiguousMatch");
  }
  if (lower === "user not found" || lower.includes("user not found")) {
    return t("adminStatusUserNotFound");
  }
  if (lower.includes("cannot remove the last administrator")) {
    return t("adminLastAdminProtect");
  }
  if (lower.includes("last_name, first_name, username, phone, email and password are required")) {
    return t("missingRegisterFields");
  }
  if (lower.includes("last_name, first_name, username, email and password are required")) {
    return t("missingRegisterFields");
  }
  if (lower.includes("phone number already registered")) {
    return t("registerPhoneExists");
  }
  if (lower.includes("last_name, first_name, email and password are required")) {
    return t("missingRegisterFields");
  }
  if (lower.includes("username cannot be empty")) {
    return t("missingRegisterFields");
  }
  if (lower.includes("username already taken")) {
    return t("usernameTaken");
  }
  if (lower.includes("invalid credentials")) {
    return t("invalidCredentials");
  }
  if (lower.includes("account is deactivated")) {
    return t("deactivated");
  }
  if (lower.includes("email and password are required")) {
    return t("missingLoginFields");
  }
  if (lower.includes("no copies available")) {
    return t("borrowNoCopies");
  }
  if (lower.includes("resource not found or not available for borrowing")) {
    return t("borrowResourceUnavailable");
  }
  if (lower.includes("total_copies cannot be less than active loans")) {
    return t("adminResourceStockTooLow");
  }
  if (lower.includes("total_copies must be a positive integer")) {
    return t("adminResourceStockInvalid");
  }
  if (lower.includes("user is not active")) {
    return t("borrowUserNotActive");
  }
  if (
    lower.includes("username, last_name, first_name, phone, email and residential_address are required")
  ) {
    return t("profileRequiredFields");
  }
  if (
    lower.includes("username, last_name, first_name, phone, email, mobile_phone and residential_address are required")
  ) {
    return t("profileRequiredFields");
  }
  if (lower.includes("national id is not set on this account")) {
    return t("profileIdCardMissingOnAccount");
  }
  if (lower.includes("id_card_number is required")) {
    return t("profileIdCardRequired");
  }
  if (lower.includes("invalid id_card_number format")) {
    return t("profileIdCardInvalidFormat");
  }
  if (lower.includes("phone number already in use")) {
    return t("profilePhoneTaken");
  }
  if (lower.includes("email already in use")) {
    return t("emailInUse");
  }
  if (lower.includes("invalid email format")) {
    return t("invalidEmailFormat");
  }
  if (lower.includes("phone must be exactly 8 digits")) {
    return t("profilePhoneEightInvalid");
  }
  if (lower.includes("could not load text from source")) {
    return t("detailReaderLoadFail");
  }
  if (lower.includes("could not download file from source")) {
    return t("detailReaderLoadFail");
  }
  if (lower.includes("no file available")) {
    return t("detailReaderLoadFail");
  }
  if (lower.includes("in-library reading is only available for plain text")) {
    return t("detailReaderLoadFail");
  }
  return msg;
}

async function request(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const url = apiUrl(path);
  let res;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (e) {
    const detail = e && e.message ? e.message : String(e);
    throw new Error(`${t("apiNetworkError")} (${detail})`);
  }
  const text = await res.text();
  let data;
  try {
    data = text.length ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg =
      typeof data === "object" && data && data.error != null
        ? data.error
        : typeof data === "string"
          ? data
          : JSON.stringify(data);
    throw new Error(msg || `HTTP ${res.status}`);
  }
  if (data === null || typeof data !== "object") {
    throw new Error(t("apiInvalidJson"));
  }
  return data;
}

/** API should only return status=1; keep this so a stale row never stays on the home grid / featured. */
function catalogOnlyActiveRows(rows) {
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.filter((r) => r != null && (r.status == null || Number(r.status) === 1));
}

/**
 * Loads the full active catalog into state.resources (home, stats, featured, book grid).
 * When the dashboard has a filter query, also fetches that subset for the admin table only.
 */
async function loadCatalog(querySuffix = null) {
  const adminSuffix =
    querySuffix !== null && querySuffix !== undefined
      ? String(querySuffix)
      : state.adminResourceListQuery || "";

  try {
    let fullRows;
    let tableRows;
    if (!adminSuffix) {
      const result = await request("/api/resources");
      fullRows = catalogOnlyActiveRows(Array.isArray(result) ? result : []);
      tableRows = fullRows;
    } else {
      const [fullRes, adminRes] = await Promise.all([
        request("/api/resources"),
        request(`/api/resources${adminSuffix}`)
      ]);
      fullRows = catalogOnlyActiveRows(Array.isArray(fullRes) ? fullRes : []);
      tableRows = catalogOnlyActiveRows(Array.isArray(adminRes) ? adminRes : []);
    }
    state.resources = fullRows;
    state.catalogError = "";
    const qKey = adminSuffix || "__all__";
    if (state._adminResourceListQueryKey !== qKey) {
      state.adminResourcePage = 1;
      state._adminResourceListQueryKey = qKey;
    }
    // Keep the homepage usable even if an admin-only table render crashes.
    renderStats();
    renderHomeCatalog();
    try {
      renderResources(tableRows);
    } catch (renderErr) {
      console.error("renderResources failed:", renderErr);
      showNotice("Catalog data loaded, but admin table rendering failed. Check console for details.", "error");
    }
  } catch (err) {
    state.resources = [];
    state.catalogError = err.message;
    state._adminResourceListQueryKey = null;
    renderStats();
    renderHomeCatalog();
    try {
      renderResources([]);
    } catch (renderErr) {
      console.error("renderResources failed after loadCatalog error:", renderErr);
    }
  }
}

function sortResourcesNewestFirst(rows) {
  if (!Array.isArray(rows) || !rows.length) {
    return [];
  }
  return [...rows].sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    if (tb !== ta) {
      return tb - ta;
    }
    return Number(b.resource_id) - Number(a.resource_id);
  });
}

/** Replace full row set from API; sorts newest-first and resets pagination source. */
function renderResources(items) {
  state.adminResourceTableAllRows = sortResourcesNewestFirst(Array.isArray(items) ? items : []);
  renderAdminResourceTableBody();
}

function renderAdminResourceTableBody() {
  const sorted = state.adminResourceTableAllRows || [];
  const total = sorted.length;
  const size = state.adminResourcePageSize || 5;
  const totalPages = Math.max(1, Math.ceil(total / size) || 1);
  let page = Math.min(Math.max(1, Number(state.adminResourcePage) || 1), totalPages);
  state.adminResourcePage = page;

  if (!total) {
    state.adminResourcesPaginationMeta = { page: 1, totalPages: 1, total: 0 };
    el.resourceList.innerHTML = `<p class="hint">${escapeHtml(t("adminResourcesEmpty"))}</p>`;
    updateAdminResourcesPaginationUi();
    return;
  }

  const start = (page - 1) * size;
  const pageRows = sorted.slice(start, start + size);
  state.adminResourcesPaginationMeta = { page, totalPages, total };

  const admin = isAdmin();
  const rows = pageRows.map((r) => {
    const available = Number(r.total_copies) - Number(r.borrowed_count || 0);
    const safeAvail = available < 0 ? 0 : available;
    const fu = r.file_url != null ? String(r.file_url).trim() : "";
    const href = safeResourceFileHref(fu);
    const urlCell = href
      ? `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(fu)}">${escapeHtml(abbrevUrlText(fu))}</a>`
      : `<span class="muted">—</span>`;
    const typeLabel = escapeHtml(resourceTypeDisplayName(r.type));
    const actionCell = admin
      ? `<td class="admin-resource-actions">
          <div class="admin-resource-action-row">
            <input type="number" class="admin-resource-copies-input" min="1" step="1" value="${Number(r.total_copies) || 1}" data-resource-copies-for="${escapeAttr(String(r.resource_id))}" aria-label="${escapeAttr(t("adminResourceCopiesInputAria"))}" />
            <button type="button" class="btn ghost btn-sm" data-admin-update-copies="${escapeAttr(String(r.resource_id))}">${escapeHtml(t("adminResourceUpdateStock"))}</button>
            <button type="button" class="btn ghost btn-sm admin-resource-delete-btn" data-admin-delete-resource="${escapeAttr(String(r.resource_id))}">${escapeHtml(t("adminResourceDelete"))}</button>
          </div>
        </td>`
      : "";
    return `
      <tr data-resource-row="${escapeAttr(String(r.resource_id))}">
        <td>${r.resource_id}</td>
        <td>${escapeHtml(r.title || "")}</td>
        <td>${escapeHtml(r.author || "")}</td>
        <td>${typeLabel}</td>
        <td>${urlCell}</td>
        <td>${r.total_copies || 0}</td>
        <td>${safeAvail}</td>
        ${actionCell}
      </tr>
    `;
  }).join("");

  const actionHead = admin ? `<th>${escapeHtml(t("adminResourceColActions"))}</th>` : "";
  el.resourceList.innerHTML = `
    <div class="table-wrap admin-resource-table-wrap">
    <table class="admin-resource-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>${escapeHtml(t("addResourceLabelTitle"))}</th>
          <th>${escapeHtml(t("addResourceLabelAuthor"))}</th>
          <th>${escapeHtml(t("adminResourceColType"))}</th>
          <th>${escapeHtml(t("adminResourceColFileUrl"))}</th>
          <th>${escapeHtml(t("addResourceLabelTotalCopies"))}</th>
          <th>${escapeHtml(t("detailMetaAvailable"))}</th>
          ${actionHead}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
  `;
  updateAdminResourcesPaginationUi();
}

function updateAdminResourcesPaginationUi() {
  const pag = document.getElementById("adminResourcesPagination");
  const info = document.getElementById("adminResourcesPageInfo");
  const prev = document.getElementById("adminResourcesPrevBtn");
  const next = document.getElementById("adminResourcesNextBtn");
  const jump = document.getElementById("adminResourcesPageJump");
  if (!pag || !info || !prev || !next) {
    return;
  }
  const meta = state.adminResourcesPaginationMeta || { page: 1, totalPages: 1, total: 0 };
  const { page, totalPages, total } = meta;
  info.textContent = tf("adminResourcesPageInfo", { page, totalPages, total });
  pag.classList.toggle("hidden", totalPages <= 1);
  prev.disabled = page <= 1;
  next.disabled = page >= totalPages;
  if (jump) {
    jump.min = "1";
    jump.max = String(totalPages);
    jump.value = String(page);
  }
}

function applyAdminUsersTableSearch() {
  const inp = document.getElementById("adminIdentifier");
  adminUsersSearchQ = inp ? String(inp.value || "").trim() : "";
  adminUsersPage = 1;
  if (isAdmin()) {
    void loadAdminUsersPage(1);
  }
}

function scheduleAdminUsersKeywordFilter() {
  clearTimeout(adminUsersKeywordDebounce);
  adminUsersKeywordDebounce = setTimeout(() => {
    adminUsersKeywordDebounce = null;
    applyAdminUsersTableSearch();
  }, 280);
}

function updateAdminUsersPaginationUi() {
  const pag = document.getElementById("adminUsersPagination");
  const info = document.getElementById("adminUsersPageInfo");
  const prev = document.getElementById("adminUsersPrevBtn");
  const next = document.getElementById("adminUsersNextBtn");
  if (!pag || !info || !prev || !next) {
    return;
  }
  if (!lastAdminUsersPayload) {
    pag.classList.add("hidden");
    return;
  }
  const { page, totalPages, total } = lastAdminUsersPayload;
  info.textContent = tf("adminUsersPageInfo", { page, totalPages, total });
  pag.classList.toggle("hidden", totalPages <= 1);
  prev.disabled = page <= 1;
  next.disabled = page >= totalPages;
}

function adminTableStatusSelect(userId, current) {
  const raw = Number(current);
  const c = raw === 0 || raw === 1 ? raw : 1;
  const opt = (v) =>
    `<option value="${v}"${c === v ? " selected" : ""}>${escapeHtml(t(`adminUserStatusOpt${v}`))}</option>`;
  return `<select class="admin-inline-select admin-user-status-select" data-user-id="${escapeAttr(
    String(userId)
  )}" data-prev="${c}" aria-label="${escapeAttr(t("usersColStatus"))}">${opt(0)}${opt(1)}</select>`;
}

function adminTableRoleSelect(userId, current) {
  const c = Number(current);
  const opt = (v) =>
    `<option value="${v}"${c === v ? " selected" : ""}>${escapeHtml(t(`adminRoleOption${v}`))}</option>`;
  return `<select class="admin-inline-select admin-user-role-select" data-user-id="${escapeAttr(
    String(userId)
  )}" data-prev="${c}" aria-label="${escapeAttr(t("usersColRole"))}">${opt(0)}${opt(1)}${opt(2)}</select>`;
}

function renderAdminUserRows(users) {
  if (!users.length) {
    el.usersList.innerHTML = `<p>${t("usersNone")}</p>`;
    return;
  }
  const rows = users.map((u) => {
    const st = Number(u.status);
    const ro = Number(u.role);
    return `
    <tr>
      <td>${u.user_id}</td>
      <td>${escapeHtml(u.last_name || "")}</td>
      <td>${escapeHtml(u.first_name || "")}</td>
      <td>${escapeHtml(u.username || "")}</td>
      <td>${escapeHtml(u.phone || "")}</td>
      <td>${escapeHtml(u.email || "")}</td>
      <td>${escapeHtml(u.id_card_number != null && u.id_card_number !== "" ? u.id_card_number : "—")}</td>
      <td class="admin-user-role-cell">${adminTableRoleSelect(u.user_id, ro)}</td>
      <td class="admin-user-status-cell">${adminTableStatusSelect(u.user_id, st)}</td>
    </tr>
  `;
  }).join("");

  el.usersList.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>${t("usersColId")}</th>
          <th>${t("profileLastName")}</th>
          <th>${t("profileFirstName")}</th>
          <th>${t("profileUsername")}</th>
          <th>${t("profilePhone")}</th>
          <th>${t("email")}</th>
          <th>${t("usersColIdCard")}</th>
          <th>${t("usersColRole")}</th>
          <th>${t("usersColStatus")}</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

async function loadAdminUsersPage(page) {
  if (!isAdmin()) {
    return;
  }
  adminUsersPage = Math.max(1, page);
  try {
    const qTrim = adminUsersSearchQ.trim();
    const qParam = qTrim ? `&q=${encodeURIComponent(qTrim)}` : "";
    const data = await request(`/api/users?page=${adminUsersPage}&limit=${ADMIN_USERS_LIMIT}${qParam}`);
    const total = Number(data.total) || 0;
    const limit = Number(data.limit) || ADMIN_USERS_LIMIT;
    const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
    let p = Number(data.page) || adminUsersPage;
    if (p > totalPages) {
      p = totalPages;
    }
    adminUsersPage = p;
    const users = Array.isArray(data.users) ? data.users : [];
    if (!users.length && total > 0 && p > 1) {
      await loadAdminUsersPage(totalPages);
      return;
    }
    lastAdminUsersPayload = {
      users,
      total,
      page: p,
      limit,
      totalPages
    };
    renderAdminUserRows(users);
    updateAdminUsersPaginationUi();
  } catch (err) {
    lastAdminUsersPayload = null;
    el.usersList.innerHTML = `<p>${escapeHtml(err.message)}</p>`;
    document.getElementById("adminUsersPagination")?.classList.add("hidden");
  }
}

el.registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const formData = new FormData(e.target);
  const body = Object.fromEntries(formData.entries());
  const lastName = String(body.last_name || "").trim();
  const firstName = String(body.first_name || "").trim();
  const usernameTrim = String(body.username || "").trim().slice(0, 50);
  const phoneDigits = String(body.phone || "").replace(/\D/g, "").slice(0, 8);
  const emailTrim = String(body.email || "").trim().toLowerCase();
  if (!lastName || !firstName || !usernameTrim || !emailTrim || !String(body.password || "").trim()) {
    showNotice(t("missingRegisterFields"), "error");
    return;
  }
  if (!/^\d{8}$/.test(phoneDigits)) {
    showNotice(t("profilePhoneEightInvalid"), "error");
    return;
  }
  const idCombined = getRegisterIdentityCardCombined();
  if (!idCombined) {
    showNotice(t("profileIdCardRequired"), "error");
    return;
  }
  if (!isValidIdentityCardFormat(idCombined)) {
    showNotice(t("profileIdCardInvalidFormat"), "error");
    return;
  }
  body.last_name = lastName;
  body.first_name = firstName;
  body.username = usernameTrim;
  body.phone = phoneDigits;
  body.email = emailTrim;

  try {
    const result = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        last_name: body.last_name,
        first_name: body.first_name,
        username: body.username,
        phone: body.phone,
        id_card_number: idCombined,
        email: body.email,
        password: body.password
      })
    });
    setSession(result.user, result.token);
    const registerMsg = tf("registerSuccess", {
      name: displayUserName(result.user) || result.user?.username || "new user"
    });
    showNotice(registerMsg, "success");
    e.target.reset();
    switchAuthPanel("login");
    switchView("home");
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("registerFail")), "error");
  }
});

document.getElementById("toggleCreateUserByAdminBtn")?.addEventListener("click", () => {
  const panel = document.getElementById("createUserByAdminPanel");
  const btn = document.getElementById("toggleCreateUserByAdminBtn");
  if (!panel || !btn) {
    return;
  }
  panel.classList.toggle("hidden");
  const open = !panel.classList.contains("hidden");
  btn.setAttribute("aria-expanded", String(open));
});

document.getElementById("createUserByAdminForm")?.addEventListener("input", (e) => {
  if (filterEightDigitPhoneFieldInput(e)) {
    return;
  }
  const tEl = e.target;
  if (tEl?.id === "adminCreateIdCardMain") {
    let raw = tEl.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 7);
    raw = raw.replace(/^[^A-Za-z]+/, "");
    if (!raw) {
      tEl.value = "";
      return;
    }
    const letter = raw[0].toUpperCase();
    const digits = raw.slice(1).replace(/[^0-9]/g, "").slice(0, 6);
    const next = letter + digits;
    if (next !== tEl.value) {
      tEl.value = next;
    }
    return;
  }
  if (tEl?.id === "adminCreateIdCardParen") {
    let next = tEl.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 1);
    next = next.toUpperCase();
    if (next !== tEl.value) {
      tEl.value = next;
    }
  }
});

document.getElementById("createUserByAdminForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin()) {
    showNotice("Admin only.", "error");
    return;
  }
  const formData = new FormData(e.target);
  const body = Object.fromEntries(formData.entries());
  const lastName = String(body.last_name || "").trim();
  const firstName = String(body.first_name || "").trim();
  const usernameTrim = String(body.username || "").trim().slice(0, 50);
  const phoneDigits = String(body.phone || "").replace(/\D/g, "").slice(0, 8);
  const emailTrim = String(body.email || "").trim().toLowerCase();
  if (!lastName || !firstName || !usernameTrim || !emailTrim || !String(body.password || "").trim()) {
    showNotice(t("missingRegisterFields"), "error");
    return;
  }
  if (!/^\d{8}$/.test(phoneDigits)) {
    showNotice(t("profilePhoneEightInvalid"), "error");
    return;
  }
  const idCombined = getAdminCreateIdentityCardCombined();
  if (!idCombined) {
    showNotice(t("profileIdCardRequired"), "error");
    return;
  }
  if (!isValidIdentityCardFormat(idCombined)) {
    showNotice(t("profileIdCardInvalidFormat"), "error");
    return;
  }
  const role = Number(body.role);
  if (![0, 1, 2].includes(role)) {
    showNotice(t("missingRegisterFields"), "error");
    return;
  }
  try {
    await request("/api/users", {
      method: "POST",
      body: JSON.stringify({
        last_name: lastName,
        first_name: firstName,
        username: usernameTrim,
        phone: phoneDigits,
        id_card_number: idCombined,
        email: emailTrim,
        password: body.password,
        role
      })
    });
    showNotice(t("adminCreateUserSuccess"), "success");
    e.target.reset();
    await loadAdminUsersPage(adminUsersPage);
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("registerFail")), "error");
  }
});

el.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const formData = new FormData(e.target);
  const raw = Object.fromEntries(formData.entries());
  const body = {
    email: String(raw.email || "").trim().toLowerCase(),
    password: raw.password
  };

  try {
    const result = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body)
    });
    setSession(result.user, result.token);
    const loginMsg = tf("loginSuccess", { name: displayUserName(result.user) || result.user?.username || "" });
    showNotice(loginMsg, "success");
    e.target.reset();
    switchView("home");
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("loginFail")), "error");
  }
});

el.logoutBtn.addEventListener("click", () => {
  clearSession();
  showNotice(t("logoutSuccess"), "info");
  setDashboardTab("summary");
});

document.getElementById("resourceSearchForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const params = new URLSearchParams();
  const formData = new FormData(e.target);
  for (const [k, v] of formData.entries()) {
    if (String(v).trim()) {
      params.append(k, String(v).trim());
    }
  }
  state.adminResourceListQuery = params.toString() ? `?${params.toString()}` : "";
  try {
    state.selectedCategory = "";
    await loadCatalog();
  } catch (err) {
    el.resourceList.innerHTML = `<p>${escapeHtml(String(err.message))}</p>`;
    state.adminResourceTableAllRows = [];
    state.adminResourcesPaginationMeta = { page: 1, totalPages: 1, total: 0 };
    document.getElementById("adminResourcesPagination")?.classList.add("hidden");
  }
});

document.getElementById("refreshResourcesBtn").addEventListener("click", async () => {
  state.selectedCategory = "";
  state.homeQuery = "";
  state.adminResourceListQuery = "";
  state.adminResourcePage = 1;
  state._adminResourceListQueryKey = null;
  if (el.homeSearchInput) {
    el.homeSearchInput.value = "";
  }
  const dashForm = document.getElementById("resourceSearchForm");
  if (dashForm) {
    dashForm.reset();
    const typeSel = document.getElementById("resourceSearchTypeSelect");
    if (typeSel) typeSel.value = "";
  }
  loadCatalog("");
});

el.dashPanelBorrow?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-borrow-return]");
  if (!btn || !isLoggedIn()) return;
  const rawId = btn.getAttribute("data-borrow-return");
  const borrowId = Number(rawId);
  if (!Number.isFinite(borrowId) || borrowId <= 0) return;
  e.preventDefault();
  if (!confirm(tf("borrowReturnConfirmMessage", { id: String(Math.floor(borrowId)) }))) {
    return;
  }
  btn.disabled = true;
  try {
    await request(`/api/borrow/return/${Math.floor(borrowId)}`, {
      method: "POST"
    });
    showNotice(t("borrowSuccessReturnTitle"), "success");
    console.log("Returned borrow ID", borrowId);
    await loadMyBorrowRecordsPanel();
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("borrowReturnFail")), "error");
  } finally {
    btn.disabled = false;
  }
});

el.usersList?.addEventListener("change", async (e) => {
  const sel = e.target;
  if (!isAdmin() || !(sel instanceof HTMLSelectElement)) {
    return;
  }
  const isStatus = sel.classList.contains("admin-user-status-select");
  const isRole = sel.classList.contains("admin-user-role-select");
  if (!isStatus && !isRole) {
    return;
  }
  const userId = sel.getAttribute("data-user-id");
  const prev = Number(sel.getAttribute("data-prev"));
  const nextVal = Number(sel.value);
  if (!userId || Number.isNaN(prev) || Number.isNaN(nextVal) || nextVal === prev) {
    return;
  }
  sel.disabled = true;
  try {
    if (isStatus) {
      await request(`/api/users/${userId}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: nextVal })
      });
    } else {
      await request(`/api/users/${userId}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: nextVal })
      });
    }
    showNotice(t("adminUserTableSaved"), "success");
    await loadAdminUsersPage(adminUsersPage);
  } catch (err) {
    sel.value = String(prev);
    showNotice(toFriendlyMessage(err.message, err.message), "error");
    sel.disabled = false;
  }
});

document.getElementById("adminUsersPrevBtn")?.addEventListener("click", () => {
  if (adminUsersPage > 1) {
    void loadAdminUsersPage(adminUsersPage - 1);
  }
});

document.getElementById("adminUsersNextBtn")?.addEventListener("click", () => {
  const max = lastAdminUsersPayload?.totalPages || 1;
  if (adminUsersPage < max) {
    void loadAdminUsersPage(adminUsersPage + 1);
  }
});

function applyAdminResourcePageJump() {
  const jump = document.getElementById("adminResourcesPageJump");
  const meta = state.adminResourcesPaginationMeta || { totalPages: 1 };
  let p = Math.floor(Number(jump?.value));
  if (!Number.isFinite(p)) {
    return;
  }
  p = Math.min(Math.max(1, p), meta.totalPages);
  state.adminResourcePage = p;
  renderAdminResourceTableBody();
}

document.getElementById("adminResourcesPrevBtn")?.addEventListener("click", () => {
  if (state.adminResourcePage > 1) {
    state.adminResourcePage -= 1;
    renderAdminResourceTableBody();
  }
});

document.getElementById("adminResourcesNextBtn")?.addEventListener("click", () => {
  const max = state.adminResourcesPaginationMeta?.totalPages || 1;
  if (state.adminResourcePage < max) {
    state.adminResourcePage += 1;
    renderAdminResourceTableBody();
  }
});

document.getElementById("adminResourcesGoPageBtn")?.addEventListener("click", () => {
  applyAdminResourcePageJump();
});

document.getElementById("adminResourcesPageJump")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    applyAdminResourcePageJump();
  }
});

document.getElementById("adminIdentifier")?.addEventListener("input", scheduleAdminUsersKeywordFilter);

el.resourceList?.addEventListener("click", async (e) => {
  const delBtn = e.target.closest("[data-admin-delete-resource]");
  if (delBtn) {
    const id = delBtn.getAttribute("data-admin-delete-resource");
    if (!id || !isAdmin()) {
      return;
    }
    if (!confirm(t("adminResourceDeleteConfirm"))) {
      return;
    }
    try {
      await request(`/api/resources/${id}/retire`, { method: "POST", body: JSON.stringify({}) });
      showNotice(t("adminResourceDeleted"), "success");
      await loadCatalog();
    } catch (err) {
      showNotice(toFriendlyMessage(err.message, err.message), "error");
    }
    return;
  }
  const updBtn = e.target.closest("[data-admin-update-copies]");
  if (updBtn) {
    const id = updBtn.getAttribute("data-admin-update-copies");
    if (!id || !isAdmin()) {
      return;
    }
    const row = el.resourceList.querySelector(`tr[data-resource-row="${id}"]`);
    const inp = row?.querySelector(`input[data-resource-copies-for="${id}"]`);
    const n = inp ? Math.max(1, Math.floor(Number(inp.value) || 1)) : 1;
    try {
      await request(`/api/resources/${id}/copies`, {
        method: "PATCH",
        body: JSON.stringify({ total_copies: n })
      });
      showNotice(t("adminResourceStockUpdated"), "success");
      await loadCatalog();
    } catch (err) {
      showNotice(toFriendlyMessage(err.message, err.message), "error");
    }
  }
});

document.getElementById("addResourceForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin()) {
    print(el.adminOutput, "Admin only.");
    return;
  }
  const data = Object.fromEntries(new FormData(e.target).entries());
  const typeNum = Number(data.type);
  const totalCopies = Math.max(1, Math.floor(Number(data.total_copies) || 1));
  const payload = {
    title: data.title,
    author: data.author,
    type: typeNum,
    description: data.description || "",
    cover_url: data.cover_url || null,
    file_url: data.file_url || null,
    file_format: data.file_format || null,
    total_copies: totalCopies
  };
  if (![1, 2, 3].includes(typeNum)) {
    print(el.adminOutput, t("addResourceTypeInvalid"));
    return;
  }

  try {
    const result = await request("/api/resources", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    showNotice(t("addResourceSuccess"), "success");
    print(el.adminOutput, result);
    e.target.reset();
    await loadCatalog();
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, err.message), "error");
    print(el.adminOutput, err.message);
  }
});

el.goHomeBtn.addEventListener("click", () => switchView("home"));
el.headerAuthBtn.addEventListener("click", () => {
  switchView("auth");
  switchAuthPanel("login");
});
el.goDashboardBtn.addEventListener("click", () => {
  switchView("dashboard")
  loadMyBorrowRecordsPanel();
  setDashboardTab("summary");
});
el.dashTabSummaryBtn.addEventListener("click", () => setDashboardTab("summary"));
el.dashTabBorrowBtn.addEventListener("click", () => setDashboardTab("borrow"));
el.dashTabUsersBtn.addEventListener("click", () => setDashboardTab("users"));
el.dashTabResourcesBtn.addEventListener("click", () => setDashboardTab("resources"));
el.authLoginTabBtn.addEventListener("click", () => switchAuthPanel("login"));
el.authRegisterTabBtn.addEventListener("click", () => switchAuthPanel("register"));
el.closeBookDetailBtn.addEventListener("click", () => switchView("home"));

el.headerProfileBtn?.addEventListener("click", async () => {
  if (!isLoggedIn()) {
    return;
  }
  switchView("profile");
  await loadProfileForm();
});

el.closeProfileBtn?.addEventListener("click", () => switchView("home"));

function filterEightDigitPhoneFieldInput(e) {
  const target = e.target;
  if (
    target?.id !== "profilePhone" &&
    target?.id !== "registerPhone" &&
    target?.id !== "adminCreatePhone"
  ) {
    return false;
  }
  const next = target.value.replace(/\D/g, "").slice(0, 8);
  if (next !== target.value) {
    target.value = next;
  }
  return true;
}

el.registerForm?.addEventListener("input", (e) => {
  if (filterEightDigitPhoneFieldInput(e)) {
    return;
  }
  const regTarget = e.target;
  if (regTarget?.id === "registerIdCardMain") {
    let raw = regTarget.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 7);
    raw = raw.replace(/^[^A-Za-z]+/, "");
    if (!raw) {
      regTarget.value = "";
      return;
    }
    const letter = raw[0].toUpperCase();
    const digits = raw.slice(1).replace(/[^0-9]/g, "").slice(0, 6);
    const next = letter + digits;
    if (next !== regTarget.value) {
      regTarget.value = next;
    }
    return;
  }
  if (regTarget?.id === "registerIdCardParen") {
    let next = regTarget.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 1);
    next = next.toUpperCase();
    if (next !== regTarget.value) {
      regTarget.value = next;
    }
  }
});

el.profileForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isLoggedIn()) {
    return;
  }
  const data = Object.fromEntries(new FormData(el.profileForm).entries());
  const emailTrim = String(data.email || "").trim();
  if (!emailTrim) {
    showNotice(t("profileEmailRequired"), "error");
    return;
  }
  data.email = emailTrim;

  const lastNameTrim = String(data.last_name || "").trim();
  const firstNameTrim = String(data.first_name || "").trim();
  if (!lastNameTrim || !firstNameTrim) {
    showNotice(t("profileNamesRequired"), "error");
    return;
  }
  data.last_name = lastNameTrim;
  data.first_name = firstNameTrim;

  data.residential_address = stripLeadingAddressBracketCode(data.residential_address || "");

  const contactPhoneDigits = String(data.phone || "").replace(/\D/g, "").slice(0, 8);
  if (!/^\d{8}$/.test(contactPhoneDigits)) {
    showNotice(t("profilePhoneEightInvalid"), "error");
    return;
  }
  const payload = {
    username: String(data.username || "").trim(),
    last_name: lastNameTrim,
    first_name: firstNameTrim,
    phone: contactPhoneDigits,
    mobile_phone: contactPhoneDigits,
    email: emailTrim,
    residential_address: data.residential_address
  };

  try {
    const updated = await request("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
    state.user = { ...state.user, ...updated };
    state.profileIdCardStored = normalizeIdentityCardInput(updated.id_card_number || "");
    localStorage.setItem("user", JSON.stringify(state.user));
    renderSession();
    const idLineAfter = document.getElementById("profileIdCardMaskedLine");
    if (idLineAfter) {
      if (state.profileIdCardStored) {
        idLineAfter.textContent = tf("profileIdCardMaskedHint", {
          masked: maskIdCard(state.profileIdCardStored)
        });
      } else {
        idLineAfter.textContent = t("profileIdCardNotOnFile");
      }
      idLineAfter.classList.remove("hidden");
    }
    showNotice(t("profileSaveSuccess"), "success");
  } catch (err) {
    showNotice(toFriendlyMessage(err.message, t("profileSaveFail")), "error");
  }
});

el.bookDetailContent.addEventListener("click", (e) => {
  if (e.target.closest("#detailGoLoginBtn")) {
    switchView("auth");
    switchAuthPanel("login");
    return;
  }
  const borrowBtn = e.target.closest("#detailBorrowBtn");
  if (borrowBtn) {
    e.preventDefault();
    submitDetailBorrow(borrowBtn);
    return;
  }
});
el.languageSelect?.addEventListener("change", (e) => {
  state.locale = e.target.value || "en";
  localStorage.setItem("locale", state.locale);
  applyLanguage();
  renderSession();
});

if (!["en", "zh-TW"].includes(state.locale)) {
  state.locale = "en";
}
initBookReadModal();
applyLanguage();
renderSession();
switchView("home");
switchAuthPanel("login");
setDashboardTab("summary");
el.resetCategoryBtn.addEventListener("click", () => {
  state.selectedCategory = "";
  state.homeQuery = "";
  if (el.homeSearchInput) {
    el.homeSearchInput.value = "";
  }
  renderHomeCatalog();
});

el.homeFeaturedBanner.addEventListener("click", (e) => {
  const root = el.homeFeaturedBanner;
  if (e.target.closest(".featured-nav")) {
    e.preventDefault();
    e.stopPropagation();
    if (e.target.closest(".featured-nav-prev")) {
      goFeaturedStep(root, -1);
    } else if (e.target.closest(".featured-nav-next")) {
      goFeaturedStep(root, 1);
    }
    restartFeaturedCarouselAutoplay(root);
    return;
  }
  const slide = e.target.closest(".featured-slide[data-book-id]");
  if (!slide) return;
  const id = Number(slide.getAttribute("data-book-id"));
  const target = state.resources.find((b) => Number(b.resource_id) === id);
  if (target) {
    void openBookDetail(target);
  }
});

el.homeSearchForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  state.homeQuery = el.homeSearchInput.value || "";
  renderHomeCatalog();
});

loadCatalog();


// —— Home ISBN scanner (Html5Qrcode: after clear()/stop, recreate instance on next start) ——
let html5QrCode = null;
let homeScannerStartLockUntil = 0;
const resultDiv = document.getElementById("scanResult");

const homeScannerConfig = {
  fps: 10,
  qrbox: { width: 300, height: 150 }
};

/**
 * Html5Qrcode camera config: MacBook / virtual cams often fail with facingMode-only.
 * Prefer a real device via getCameras(); deprioritize OBS/virtual; fallback facingMode user → environment.
 */
async function getHtml5QrcodeCameraConfig() {
  if (typeof Html5Qrcode === "undefined") {
    return { facingMode: "user" };
  }
  if (typeof Html5Qrcode.getCameras === "function") {
    try {
      const cameras = await Html5Qrcode.getCameras();
      if (cameras && cameras.length > 0) {
        const labelOf = (c) => String(c.label || "").toLowerCase();
        const scoreCam = (c) => {
          const lab = labelOf(c);
          let s = 0;
          if (/obs|virtual|dummy|null|screen capture/i.test(lab)) s -= 200;
          if (/back|rear|environment/i.test(lab)) s += 80;
          if (/facetime|face hd|face time|iphone|ipad/i.test(lab)) s += 60;
          if (/front|user|macbook|built-in|built in|integrated/i.test(lab)) s += 50;
          if (/usb|hd webcam|camera/i.test(lab)) s += 15;
          return s;
        };
        const sorted = [...cameras].sort((a, b) => scoreCam(b) - scoreCam(a));
        const best = sorted[0];
        return { deviceId: { exact: best.id } };
      }
    } catch (e) {
      console.warn("getHtml5QrcodeCameraConfig: getCameras failed", e);
    }
  }
  return { facingMode: "user" };
}

/** Dashboard scanner: qrbox must fit inside the viewfinder; fixed 300×150 often breaks on narrow / just-opened panels. */
function getDashboardHtml5ScanConfig() {
  return {
    fps: 10,
    aspectRatio: 1.777778,
    qrbox: (viewfinderWidth, viewfinderHeight) => {
      const vw = Math.max(1, Number(viewfinderWidth) || 320);
      const vh = Math.max(1, Number(viewfinderHeight) || 260);
      const w = Math.max(120, Math.min(300, Math.floor(vw * 0.88)));
      const h = Math.max(48, Math.min(160, Math.floor(vh * 0.42)));
      return { width: w, height: h };
    }
  };
}

/** Wait until #reader1 has non-zero layout after panel display:flex (Html5Qrcode needs real dimensions). */
async function waitForDashboardScannerLayout() {
  await new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve);
    });
  });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const el = document.getElementById("reader1");
  if (el && (el.clientWidth < 2 || el.clientHeight < 2)) {
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

/** 將條碼讀值整理成與館藏 ISBN 欄位比對用字串（多為 13 位數字）。 */
function normalizeIsbnFromScan(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const digits = s.replace(/[^\dXx]/g, "");
  return digits.length ? digits : s;
}

/** 開啟掃描視窗後自動呼叫（外層掃描鈕已代表「要掃描」）。 */
async function startHomeIsbnCamera() {
  if (!el.homeIsbnScannerModal?.classList.contains("is-open")) return;
  if (!resultDiv) return;
  const now = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  if (now < homeScannerStartLockUntil) return;
  homeScannerStartLockUntil = now + 600;

  homeScanCameraEverStarted = true;
  homeScanStartFailed = false;
  updateHomeScannerDismissUI();

  resultDiv.innerText = t("camOpen");
  resultDiv.style.color = "#000";

  const readerEl = document.getElementById("reader");
  if (readerEl) readerEl.style.display = "block";

  if (!html5QrCode) {
    if (typeof Html5Qrcode !== "function") {
      homeScanCameraEverStarted = false;
      homeScanStartFailed = true;
      updateHomeScannerDismissUI();
      resultDiv.innerText = t("scanError") + " Html5Qrcode library failed to load.";
      resultDiv.style.color = "red";
      if (readerEl) readerEl.style.display = "none";
      return;
    }
    try {
      html5QrCode = new Html5Qrcode("reader");
    } catch (createErr) {
      homeScanCameraEverStarted = false;
      homeScanStartFailed = true;
      updateHomeScannerDismissUI();
      resultDiv.innerText = t("scanError") + (createErr?.message || createErr);
      resultDiv.style.color = "red";
      if (readerEl) readerEl.style.display = "none";
      return;
    }
  }

  let camConfig;
  try {
    camConfig = await getHtml5QrcodeCameraConfig();
  } catch (e) {
    camConfig = { facingMode: "user" };
  }

  try {
    await html5QrCode.start(
      camConfig,
      homeScannerConfig,
      (isbnCode) => {
        homeScanSuccessRecorded = true;
        updateHomeScannerDismissUI();
        resultDiv.innerText = t("scanSuccessful") + isbnCode;
        resultDiv.style.color = "green";
        console.log(t("isbnCode"), isbnCode);
        try {
          JsBarcode("#barcode", isbnCode, {
            format: "EAN13",
            lineColor: "#3d6a18",
            width: 2,
            height: 100,
            displayValue: true
          });
        } catch (barErr) {
          console.warn("JsBarcode", barErr);
        }

        const normalized = normalizeIsbnFromScan(isbnCode);
        void (async () => {
          try {
            const book = await request(`/api/resources/isbn/${encodeURIComponent(normalized)}`);
            if (el.homeSearchInput) el.homeSearchInput.value = normalized;
            state.homeQuery = normalized;
            closeHomeIsbnScannerModal();
            await openBookDetail(book);
          } catch (lookupErr) {
            console.warn("ISBN lookup:", lookupErr);
            if (el.homeSearchInput) el.homeSearchInput.value = normalized || String(isbnCode);
            state.homeQuery = (normalized || String(isbnCode)).trim();
            renderHomeCatalog();
            closeHomeIsbnScannerModal();
            showNotice(t("homeSearchIsbnFallbackHint"), "info");
          }
        })();
      },
      (errorMessage) => {
        console.log(errorMessage);
      }
    );
  } catch (err) {
    console.log(err);
    homeScanCameraEverStarted = false;
    homeScanStartFailed = true;
    updateHomeScannerDismissUI();
    resultDiv.innerText = t("scanError") + err;
    resultDiv.style.color = "red";
    stopScanning();
  }
}

function disposeHomeHtml5QrCode() {
  const readerEl = document.getElementById("reader");
  if (!html5QrCode) {
    if (readerEl) readerEl.innerHTML = "";
    return Promise.resolve();
  }
  const scanner = html5QrCode;
  try {
    const p = scanner.stop();
    if (p && typeof p.then === "function") {
      return p
        .then(() => {
          try {
            if (typeof scanner.clear === "function") scanner.clear();
          } catch (e) {
            /* ignore */
          }
          html5QrCode = null;
          if (readerEl) readerEl.innerHTML = "";
        })
        .catch(() => {
          html5QrCode = null;
          if (readerEl) readerEl.innerHTML = "";
        });
    }
  } catch (e) {
    /* ignore */
  }
  try {
    if (typeof scanner.clear === "function") scanner.clear();
  } catch (e) {
    /* ignore */
  }
  html5QrCode = null;
  if (readerEl) readerEl.innerHTML = "";
  return Promise.resolve();
}

function canDismissHomeScanner() {
  return true;
}

function updateHomeScannerDismissUI() {
  if (el.scannerStripCloseFab) {
    el.scannerStripCloseFab.disabled = false;
    el.scannerStripCloseFab.classList.remove("home-search-fab--locked");
    el.scannerStripCloseFab.title = "";
  }
  if (el.homeIsbnScannerHeaderClose) {
    el.homeIsbnScannerHeaderClose.disabled = false;
  }
}

function tryDismissHomeIsbnScanner() {
  closeHomeIsbnScannerModal();
}

function openHomeIsbnScannerModal() {
  if (!el.homeIsbnScannerModal) return;
  void disposeDashboardHtml5QrCode();
  if (typeof stopScanning1 === "function") {
    try {
      stopScanning1();
    } catch (e) {
      /* ignore */
    }
  }
  const readerEl = document.getElementById("reader");
  if (readerEl) readerEl.style.display = "none";
  homeScanCameraEverStarted = false;
  homeScanSuccessRecorded = false;
  homeScanStartFailed = false;
  if (resultDiv) {
    resultDiv.innerText = t("scanResult");
    resultDiv.style.color = "";
  }
  const bc = document.getElementById("barcode");
  if (bc) bc.innerHTML = "";
  el.homeIsbnScannerModal.classList.add("is-open");
  el.homeIsbnScannerModal.setAttribute("aria-hidden", "false");
  if (el.scannerOpenFab) el.scannerOpenFab.style.display = "none";
  if (el.scannerStripCloseFab) el.scannerStripCloseFab.style.display = "inline-flex";
  updateHomeScannerDismissUI();

  const done = disposeHomeHtml5QrCode();
  const afterDispose = () => {
    setTimeout(() => startHomeIsbnCamera(), 0);
  };
  if (done && typeof done.then === "function") {
    done.then(afterDispose).catch(afterDispose);
  } else {
    afterDispose();
  }
}

function closeHomeIsbnScannerModal() {
  try {
    stopScanning();
  } catch (err) {
    console.error("stopScanning in closeHomeIsbnScannerModal:", err);
  }
  if (el.homeIsbnScannerModal) {
    el.homeIsbnScannerModal.classList.remove("is-open");
    el.homeIsbnScannerModal.setAttribute("aria-hidden", "true");
  }
  if (el.scannerOpenFab) el.scannerOpenFab.style.display = "inline-flex";
  if (el.scannerStripCloseFab) {
    el.scannerStripCloseFab.style.display = "none";
    el.scannerStripCloseFab.disabled = false;
    el.scannerStripCloseFab.classList.remove("home-search-fab--locked");
    el.scannerStripCloseFab.title = "";
  }
  homeScanCameraEverStarted = false;
  homeScanSuccessRecorded = false;
  homeScanStartFailed = false;
}

el.scannerOpenFab?.addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openHomeIsbnScannerModal();
});
el.scannerStripCloseFab?.addEventListener("click", () => tryDismissHomeIsbnScanner());
el.homeIsbnScannerBackdrop?.addEventListener("click", () => tryDismissHomeIsbnScanner());
el.homeIsbnScannerHeaderClose?.addEventListener("click", () => tryDismissHomeIsbnScanner());

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!el.homeIsbnScannerModal?.classList.contains("is-open")) return;
  e.preventDefault();
  tryDismissHomeIsbnScanner();
});

function stopScanning() {
  if (!resultDiv) return;
  resultDiv.innerText = t("scanResult");
  if (!html5QrCode) {
    const readerEl = document.getElementById("reader");
    if (readerEl) readerEl.style.display = "none";
    homeScanCameraEverStarted = false;
    return;
  }
  let stopPromise;
  try {
    stopPromise = html5QrCode.stop();
  } catch (err) {
    console.error(t("camError"), err);
    homeScanCameraEverStarted = false;
    html5QrCode = null;
    const readerEl = document.getElementById("reader");
    if (readerEl) {
      readerEl.style.display = "none";
      readerEl.innerHTML = "";
    }
    return;
  }
  if (stopPromise && typeof stopPromise.then === "function") {
    stopPromise
      .then(() => {
        try {
          if (html5QrCode && typeof html5QrCode.clear === "function") {
            html5QrCode.clear();
          }
        } catch (clearErr) {
          console.error("html5QrCode.clear", clearErr);
        }
        html5QrCode = null;
        const readerEl = document.getElementById("reader");
        if (readerEl) {
          readerEl.style.display = "none";
          readerEl.innerHTML = "";
        }
        homeScanCameraEverStarted = false;
      })
      .catch((err) => {
        console.error(t("camError"), err);
        html5QrCode = null;
        const readerEl = document.getElementById("reader");
        if (readerEl) {
          readerEl.style.display = "none";
          readerEl.innerHTML = "";
        }
        homeScanCameraEverStarted = false;
      });
  } else {
    html5QrCode = null;
    homeScanCameraEverStarted = false;
  }
}

// 初始化掃描對象（延後建立，避免 reader1 或按鈕缺失時中斷整支 app.js）
let html5QrCode1 = null;
const resultDiv1 = document.getElementById("scanResult1");
const dashScannerPanel = document.getElementById("isbnscanner1");
const dashScannerToggleBtn = document.getElementById("scannerBtn1");

function syncDashScannerToggleLabel() {
  const btn = document.getElementById("scannerBtn1");
  const panel = document.getElementById("isbnscanner1");
  if (!btn || !panel) return;
  const isOpen =
    panel.dataset.scannerOpen === "1" ||
    panel.style.display === "flex" ||
    panel.style.display === "block";
  btn.textContent = isOpen ? t("scannerBtn2") : t("scannerBtn1");
  btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  panel.setAttribute("aria-hidden", isOpen ? "false" : "true");
}

async function recreateDashboardHtml5QrcodeInstance() {
  await disposeDashboardHtml5QrCode();
  if (typeof Html5Qrcode !== "function") {
    return;
  }
  html5QrCode1 = new Html5Qrcode("reader1");
}

function disposeDashboardHtml5QrCode() {
  const readerEl = document.getElementById("reader1");
  if (!html5QrCode1) {
    if (readerEl) readerEl.innerHTML = "";
    return Promise.resolve();
  }
  const scanner = html5QrCode1;
  try {
    const p = scanner.stop();
    if (p && typeof p.then === "function") {
      return p
        .then(() => {
          try {
            if (typeof scanner.clear === "function") scanner.clear();
          } catch (e) {
            /* ignore */
          }
          html5QrCode1 = null;
          if (readerEl) readerEl.innerHTML = "";
        })
        .catch(() => {
          html5QrCode1 = null;
          if (readerEl) readerEl.innerHTML = "";
        });
    }
  } catch (e) {
    /* ignore */
  }
  try {
    if (typeof scanner.clear === "function") scanner.clear();
  } catch (e) {
    /* ignore */
  }
  html5QrCode1 = null;
  if (readerEl) readerEl.innerHTML = "";
  return Promise.resolve();
}

/** 儀表板掃描面板展開後自動呼叫。 */
async function startDashboardIsbnCamera() {
  if (!dashScannerPanel) return;
  const visible =
    dashScannerPanel.dataset.scannerOpen === "1" ||
    dashScannerPanel.style.display === "flex" ||
    dashScannerPanel.style.display === "block";
  if (!visible) return;
  if (!resultDiv1) return;
  resultDiv1.innerText = t("camOpen1");
  resultDiv1.style.color = "#000";

  const reader1El = document.getElementById("reader1");
  if (reader1El) reader1El.style.display = "block";

  const scanConfig = getDashboardHtml5ScanConfig();

  try {
    if (!html5QrCode1 && typeof Html5Qrcode === "function") {
      try {
        html5QrCode1 = new Html5Qrcode("reader1");
      } catch (createErr) {
        console.error(createErr);
        resultDiv1.innerText = t("scanError1") + (createErr && createErr.message ? createErr.message : createErr);
        resultDiv1.style.color = "red";
        if (reader1El) reader1El.style.display = "none";
        return;
      }
    }
    if (!html5QrCode1) {
      resultDiv1.innerText = t("scanError1");
      resultDiv1.style.color = "red";
      if (reader1El) reader1El.style.display = "none";
      return;
    }

    let camConfig;
    try {
      camConfig = await getHtml5QrcodeCameraConfig();
    } catch (e) {
      camConfig = { facingMode: "user" };
    }

    await waitForDashboardScannerLayout();

    const runScan = async (isbnCode1) => {
      try {
        resultDiv1.innerText = t("searching") + isbnCode1;
        resultDiv1.style.color = "green";

        const normalized = normalizeIsbnFromScan(isbnCode1);
        const book = await request(`/api/resources/isbn/${encodeURIComponent(normalized)}`);
        const rid = book.resource_id;

        const res = await request(`/api/resources/isbnBorrowCheck/${rid}`);

        if (res.action === "returned") {
          showNotice(t("borrowSuccessReturnTitle"), "success");
          if (typeof loadMyBorrowRecordsPanel === "function") await loadMyBorrowRecordsPanel();
          if (typeof loadCatalog === "function") await loadCatalog();
        } else if (res.action === "show_detail") {
          showNotice(t("notBorrowed"), "info");
          openBookDetail(res.book);
        }

        stopScanning1();
      } catch (err) {
        console.error("error to search:", err);
        resultDiv1.innerText = t("scanError1");
        resultDiv1.style.color = "red";
        showNotice(err.message || t("notBorrowed"), "error");
      }
    };

    const onFrameFailure = () => {};

    try {
      await html5QrCode1.start(camConfig, scanConfig, runScan, onFrameFailure);
    } catch (startErr) {
      console.warn("Dashboard scanner: primary camera failed, retrying", startErr);
      try {
        if (html5QrCode1 && typeof html5QrCode1.stop === "function") {
          await html5QrCode1.stop();
        }
      } catch (e) {
        /* ignore */
      }
      await recreateDashboardHtml5QrcodeInstance();
      if (!html5QrCode1) {
        throw new Error("Dashboard scanner: could not recreate Html5Qrcode");
      }
      try {
        await html5QrCode1.start({ facingMode: "user" }, scanConfig, runScan, onFrameFailure);
      } catch (startErr2) {
        console.warn("Dashboard scanner: user facingMode failed, retrying environment", startErr2);
        try {
          if (html5QrCode1 && typeof html5QrCode1.stop === "function") {
            await html5QrCode1.stop();
          }
        } catch (e) {
          /* ignore */
        }
        await recreateDashboardHtml5QrcodeInstance();
        if (!html5QrCode1) {
          throw new Error("Dashboard scanner: could not recreate Html5Qrcode");
        }
        await html5QrCode1.start({ facingMode: "environment" }, scanConfig, runScan, onFrameFailure);
      }
    }
  } catch (err) {
    resultDiv1.innerText = t("scanError1") + err;
    stopScanning1();
  }
}

function stopScanning1() {
  if (resultDiv1) resultDiv1.innerText = t("scanResult1");
  if (!html5QrCode1) {
    const r1 = document.getElementById("reader1");
    if (r1) {
      r1.style.display = "none";
      r1.innerHTML = "";
    }
    return;
  }
  let stopPromise;
  try {
    stopPromise = html5QrCode1.stop();
  } catch (err) {
    console.error(t("camError1"), err);
    html5QrCode1 = null;
    const r1 = document.getElementById("reader1");
    if (r1) {
      r1.style.display = "none";
      r1.innerHTML = "";
    }
    return;
  }
  if (stopPromise && typeof stopPromise.then === "function") {
    stopPromise
      .then(() => {
        try {
          if (html5QrCode1 && typeof html5QrCode1.clear === "function") {
            html5QrCode1.clear();
          }
        } catch (clearErr) {
          console.error("html5QrCode1.clear", clearErr);
        }
        html5QrCode1 = null;
        const r1 = document.getElementById("reader1");
        if (r1) {
          r1.style.display = "none";
          r1.innerHTML = "";
        }
      })
      .catch((err) => {
        console.error(t("camError1"), err);
        html5QrCode1 = null;
        const r1 = document.getElementById("reader1");
        if (r1) {
          r1.style.display = "none";
          r1.innerHTML = "";
        }
      });
  } else {
    html5QrCode1 = null;
  }
}

dashScannerToggleBtn?.addEventListener("click", () => {
  removeLegacyDashboardScannerChrome();
  if (!dashScannerPanel) return;
  const isOpen =
    dashScannerPanel.dataset.scannerOpen === "1" ||
    dashScannerPanel.style.display === "flex" ||
    dashScannerPanel.style.display === "block";
  if (isOpen) {
    delete dashScannerPanel.dataset.scannerOpen;
    dashScannerPanel.style.display = "none";
    stopScanning1();
    void disposeDashboardHtml5QrCode();
    syncDashScannerToggleLabel();
    return;
  }
  if (typeof closeHomeIsbnScannerModal === "function") {
    closeHomeIsbnScannerModal();
  }
  const done = disposeDashboardHtml5QrCode();
  const afterDispose = () => {
    setTimeout(() => void startDashboardIsbnCamera(), 120);
  };
  if (done && typeof done.then === "function") {
    done.then(afterDispose).catch(afterDispose);
  } else {
    afterDispose();
  }
  const reader1El = document.getElementById("reader1");
  if (reader1El) reader1El.style.display = "none";
  if (resultDiv1) {
    resultDiv1.innerText = t("scanResult1");
    resultDiv1.style.color = "";
  }
  dashScannerPanel.dataset.scannerOpen = "1";
  dashScannerPanel.style.display = "flex";
  syncDashScannerToggleLabel();
  requestAnimationFrame(() => syncDashScannerToggleLabel());
});

