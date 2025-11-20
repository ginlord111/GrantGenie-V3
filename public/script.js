/**
 * GrantGenie - Unified Rendering Architecture
 * Panel = PDF with checksum verification
 */

// Initialize toolkit configuration for PDF exports
window.currentToolkitName = "GrantGenie";
window.currentToolkitLogo = "grantgenie-logo.png"; // Full-size logo for crisp PDF rendering

// =====================================================
// THEME MANAGER (keeping existing functionality)
// =====================================================
class ThemeManager {
  constructor() {
    this.STORAGE_KEY = "ybg-theme";
    this.THEME_LIGHT = "theme-light";
    this.THEME_DARK = "theme-dark";
    this.init();
  }

  init() {
    const storedTheme = localStorage.getItem(this.STORAGE_KEY);
    const systemPrefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)"
    ).matches;

    let initialTheme;
    if (storedTheme) {
      initialTheme = storedTheme;
    } else if (systemPrefersDark) {
      initialTheme = this.THEME_DARK;
    } else {
      initialTheme = this.THEME_LIGHT;
    }

    this.setTheme(initialTheme, false);
    this.bindToggle();
  }

  setTheme(theme, persist = true) {
    const htmlElement = document.documentElement;
    const themeIcon = document.getElementById("themeIcon");

    htmlElement.classList.remove(this.THEME_LIGHT, this.THEME_DARK);
    htmlElement.classList.add(theme);

    if (themeIcon) {
      themeIcon.textContent = theme === this.THEME_DARK ? "🌙" : "☀️";
    }

    if (persist) {
      localStorage.setItem(this.STORAGE_KEY, theme);
    }
  }

  bindToggle() {
    const toggleBtn = document.getElementById("themeToggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const current = document.documentElement.classList.contains(
          this.THEME_DARK
        )
          ? this.THEME_DARK
          : this.THEME_LIGHT;
        const newTheme =
          current === this.THEME_DARK ? this.THEME_LIGHT : this.THEME_DARK;
        this.setTheme(newTheme);
      });
    }
  }
}

// =====================================================
// COMPLIANCE TOOLKIT - UNIFIED RENDERING SYSTEM
// =====================================================
class ComplianceToolkit {
  constructor() {
    this.currentResult = null;
    this.auth = window.supabaseAuth || null;
    this.ownerId = this.getOrCreateOwnerId(); // Keep for backwards compatibility
    this.dashboardLoginUrl =
      window.DASHBOARD_LOGIN_URL || "https://portal.yourbizguru.com/login";
    this.isAuthenticated = false;
    this.authModal = null;
    this.authLoginBtn = null;
    this.authCheckInFlight = false;

    this.lockForm(true);
    this.initAuthGate();
    this.init();

    window.addEventListener("focus", () => {
      if (!this.isAuthenticated) {
        this.initAuthGate();
      }
    });
  }

  // ========================================================
  // AUTHENTICATION HEADERS
  // ========================================================
  getAuthHeaders() {
    // Use Supabase auth if available, fallback to ownerId
    if (this.auth) {
      return this.auth.getAuthHeaders();
    }

    // Fallback for backwards compatibility
    return this.ownerId ? { "X-Owner-Id": this.ownerId } : {};
  }

  // ========================================================
  // OWNER ID MANAGEMENT (Guest Ownership - Backwards Compatibility)
  // ========================================================
  getOrCreateOwnerId() {
    let ownerId = localStorage.getItem("ybg_owner_id");
    if (!ownerId) {
      // Generate UUID v4
      ownerId = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
        /[xy]/g,
        function (c) {
          const r = (Math.random() * 16) | 0;
          const v = c === "x" ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        }
      );
      localStorage.setItem("ybg_owner_id", ownerId);
    }
    return ownerId;
  }

  init() {
    this.bindFormSubmit();
    this.bindActions();
    this.bindDropdownMenus();
    this.loadCurrentResult();
  }

  lockForm(disabled) {
    const controls = document.querySelectorAll(
      "#toolkitForm input, #toolkitForm select, #toolkitForm textarea, #toolkitForm button"
    );
    controls.forEach((element) => {
      element.disabled = disabled;
    });
    const clearBtn = document.getElementById("clearHistoryBtn");
    if (clearBtn) {
      clearBtn.disabled = disabled;
    }
  }

  async initAuthGate() {
    if (this.authCheckInFlight) {
      return;
    }

    this.authCheckInFlight = true;
    try {
      const response = await fetch("/api/auth/status", {
        credentials: "include",
      });

      if (response.ok) {
        this.isAuthenticated = true;
        this.hideAuthModal();
        this.lockForm(false);
        return;
      }

      const data = await response.json().catch(() => ({}));
      this.isAuthenticated = false;
      this.showAuthModal(data?.loginUrl);
    } catch (error) {
      console.warn("[Auth] Status check failed:", error);
      this.isAuthenticated = false;
      this.showAuthModal();
    } finally {
      this.authCheckInFlight = false;
    }
  }

  showAuthModal(loginUrl) {
    if (!this.authModal) {
      this.authModal = document.getElementById("authGate");
    }
    if (!this.authLoginBtn) {
      this.authLoginBtn = document.getElementById("authGateLoginBtn");
    }

    if (this.authModal) {
      this.authModal.classList.remove("hidden");
    }
    if (this.authLoginBtn) {
      this.authLoginBtn.disabled = false;
      this.authLoginBtn.onclick = () => this.redirectToDashboard(loginUrl);
    }

    this.lockForm(true);
  }

  hideAuthModal() {
    if (this.authModal) {
      this.authModal.classList.add("hidden");
    }
  }

  buildLoginUrl(customUrl) {
    const target = customUrl || this.dashboardLoginUrl;
    try {
      const url = new URL(target);
      url.searchParams.set("redirect", window.location.href);
      return url.toString();
    } catch (error) {
      console.warn("[Auth] Invalid login URL provided, using default.");
      return this.dashboardLoginUrl;
    }
  }

  redirectToDashboard(customUrl) {
    const finalUrl = this.buildLoginUrl(customUrl);
    window.location.href = finalUrl;
  }

  // ========================================================
  // USAGE TRACKING (30-report soft launch limit)
  // ========================================================
  async checkUsageLimit() {
    try {
      const response = await fetch("/api/usage/check");
      if (!response.ok) {
        console.warn("[Usage] Check failed, allowing generation");
        return { allowed: true, count: 0 };
      }
      const data = await response.json();
      console.log(`[Usage] Current count: ${data.reportCount}/${data.limit}`);
      return {
        allowed: !data.hasReachedLimit,
        count: data.reportCount,
        limit: data.limit,
      };
    } catch (error) {
      console.error("[Usage] Check error:", error);
      return { allowed: true, count: 0 }; // Fail open
    }
  }

  async incrementUsage() {
    try {
      const response = await fetch("/api/usage/increment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (response.ok) {
        const data = await response.json();
        console.log(`[Usage] Incremented to ${data.reportCount}/${data.limit}`);
        return data;
      }
    } catch (error) {
      console.error("[Usage] Increment error:", error);
    }
  }

  showLimitReachedAlert(count, limit) {
    const message = `You've reached your ${limit}-report limit for the GrantGenie soft launch.`;
    const upgradeUrl = "https://grantgenie.com/checkout"; // TODO: Replace with actual checkout URL

    // Create modal alert
    const modal = document.createElement("div");
    modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
        `;

    modal.innerHTML = `
            <div style="
                background: var(--card-bg);
                border: 1px solid var(--border-color);
                border-radius: 8px;
                padding: 32px;
                max-width: 500px;
                text-align: center;
            ">
                <h2 style="color: var(--text-primary); margin-bottom: 16px;">Report Limit Reached</h2>
                <p style="color: var(--text-secondary); margin-bottom: 24px;">${message}</p>
                <p style="color: var(--text-secondary); margin-bottom: 24px;">
                    Please upgrade or purchase additional access to continue generating compliance reports.
                </p>
                <div style="display: flex; gap: 12px; justify-content: center;">
                    <a href="${upgradeUrl}" target="_blank" style="
                        background: var(--ybg-brand-primary);
                        color: white;
                        padding: 12px 24px;
                        border-radius: 6px;
                        text-decoration: none;
                        font-weight: 600;
                    ">Upgrade Now ($97)</a>
                    <button id="closeLimit" style="
                        background: transparent;
                        border: 1px solid var(--border-color);
                        color: var(--text-primary);
                        padding: 12px 24px;
                        border-radius: 6px;
                        cursor: pointer;
                    ">Close</button>
                </div>
            </div>
        `;

    document.body.appendChild(modal);

    const closeBtn = modal.querySelector("#closeLimit");
    const handleClose = () => {
      document.body.removeChild(modal);
    };

    closeBtn?.addEventListener("click", handleClose);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) handleClose();
    });
  }

  // ========================================================
  // CHECKSUM (djb2 hash for Panel=PDF verification)
  // ========================================================
  checksum(str) {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
    }
    return ("00000000" + (hash >>> 0).toString(16)).slice(-8);
  }

  // ========================================================
  // HELPERS FOR SAFE CONTENT
  // ========================================================
  ensure(val) {
    if (Array.isArray(val)) return val.length ? val : null;
    return val && String(val).trim() ? val : null;
  }

  escapeHtml(str) {
    if (!str) return "";
    const div = document.createElement("div");
    div.textContent = String(str);
    return div.innerHTML;
  }

  safePlaceholder(val) {
    // Returns escaped content or styled placeholder
    if (!val || (Array.isArray(val) && val.length === 0)) {
      return '<em style="color: rgb(var(--text-muted));">[Pending Input]</em>';
    }
    return this.escapeHtml(val);
  }

  // ========================================================
  // UNIFIED HTML RENDERER (single source of truth)
  // ========================================================
  renderStructuredHTML(payload, generated) {
    const {
      summary = "",
      needsStatement = "",
      programDescription = "",
      outcomesEvaluation = "",
      budgetNarrative = [],
      timeline = [],
      recommendations = [],
    } = generated || {};

    // Build header metadata
    const headerBlock = `
            <div class="doc-meta">
                <div><strong>Project:</strong> ${this.safePlaceholder(
                  payload.projectName
                )}</div>
                <div><strong>Organization:</strong> ${this.safePlaceholder(
                  payload.organizationType
                )}</div>
                <div><strong>Grant Type:</strong> ${this.safePlaceholder(
                  payload.grantType
                )}</div>
                <div><strong>Budget:</strong> ${this.safePlaceholder(
                  payload.budgetAmount
                )}</div>
                <div><strong>Tone:</strong> ${this.safePlaceholder(
                  payload.tone || "Professional"
                )}</div>
            </div>
            <hr/>
        `;

    // Build sections
    const budgetItems =
      budgetNarrative && budgetNarrative.length > 0
        ? budgetNarrative
        : ["[Budget details to be provided]"];
    const budgetHTML = budgetItems
      .map((item) => `<li>${this.escapeHtml(item)}</li>`)
      .join("");

    const timelineItems =
      timeline && timeline.length > 0
        ? timeline
        : [
            {
              phase: "[Phase]",
              activity: "[Activity]",
              timeframe: "[Timeframe]",
              milestone: "[Milestone]",
            },
          ];
    const timelineRows = timelineItems
      .map(
        (row) => `
            <tr>
                <td>${this.safePlaceholder(row.phase)}</td>
                <td>${this.safePlaceholder(row.activity)}</td>
                <td>${this.safePlaceholder(row.timeframe)}</td>
                <td>${this.safePlaceholder(row.milestone)}</td>
            </tr>
        `
      )
      .join("");

    const recItems =
      recommendations && recommendations.length > 0
        ? recommendations
        : ["Review and refine your proposal before submission"];
    const recList = recItems
      .map((r, i) => {
        // Remove any leading numbers (e.g., "1. " or "1. 1. ") that AI might add
        const cleanText = this.escapeHtml(r).replace(/^(\d+\.\s*)+/, "");
        return `<li><strong>${i + 1}.</strong> ${cleanText}</li>`;
      })
      .join("");

    // Assemble final HTML
    const html = `
            ${headerBlock}

            <section class="compliance-section">
                <h2 class="section-title">Executive Summary</h2>
                <div class="section-content">${this.safePlaceholder(
                  summary
                )}</div>
            </section>

            <section class="compliance-section">
                <h3 class="section-title">Needs Statement</h3>
                <div class="section-content">${this.safePlaceholder(
                  needsStatement
                )}</div>
            </section>

            <section class="compliance-section">
                <h3 class="section-title">Program Description</h3>
                <div class="section-content">${this.safePlaceholder(
                  programDescription
                )}</div>
            </section>

            <section class="compliance-section">
                <h3 class="section-title">Outcomes & Evaluation</h3>
                <div class="section-content">${this.safePlaceholder(
                  outcomesEvaluation
                )}</div>
            </section>

            <section class="compliance-section">
                <h3 class="section-title">Budget Narrative</h3>
                <ul class="checklist">${budgetHTML}</ul>
            </section>

            <section class="compliance-section">
                <h3 class="section-title">Implementation Timeline</h3>
                <div class="table-container">
                    <table class="compliance-table grid">
                        <thead>
                            <tr><th>Phase</th><th>Activity</th><th>Timeframe</th><th>Milestone</th></tr>
                        </thead>
                        <tbody>${timelineRows}</tbody>
                    </table>
                </div>
            </section>

            <section class="compliance-section">
                <h3 class="section-title">Recommendations for Strengthening Your Proposal</h3>
                <ol class="recs">${recList}</ol>
            </section>
        `;

    return html;
  }

  // ========================================================
  // FORM SUBMISSION
  // ========================================================
  bindFormSubmit() {
    const form = document.getElementById("toolkitForm");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        await this.handleGenerate();
      });
    }
  }

  async handleGenerate() {
    if (!this.isAuthenticated) {
      this.showAuthModal();
      this.showError("Please login on the dashboard to continue.");
      return;
    }

    try {
      // Check usage limit before generating
      const usageCheck = await this.checkUsageLimit();
      if (!usageCheck.allowed) {
        this.showLimitReachedAlert(usageCheck.count, usageCheck.limit);
        return;
      }

      // Show loading state
      this.setLoadingState(true);

      // Collect form data
      const payload = {
        projectName: document.getElementById("projectName")?.value.trim() || "",
        organizationType:
          document.getElementById("organizationType")?.value || "",
        problemNeed: document.getElementById("problemNeed")?.value.trim() || "",
        solutionActivities:
          document.getElementById("solutionActivities")?.value.trim() || "",
        outcomesImpact:
          document.getElementById("outcomesImpact")?.value.trim() || "",
        budgetAmount:
          document.getElementById("budgetAmount")?.value.trim() || "",
        grantType: document.getElementById("grantType")?.value || "",
        tone: document.getElementById("tone")?.value || "Professional",
      };

      // Call backend for structured JSON
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formData: payload }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(
          error.error ||
            "We couldn't generate your compliance report. Please try again."
        );
      }

      const generated = await response.json();

      // Build ONE HTML using unified renderer
      const html = this.renderStructuredHTML(payload, generated);

      // Display in panel
      const resultsContainer = document.getElementById("resultsContainer");
      if (resultsContainer) {
        resultsContainer.innerHTML = html;
      }

      // Compute checksum on exact HTML
      const cs = this.checksum(html);

      // Store result (single source of truth)
      this.currentResult = {
        id: "r_" + Date.now(),
        payload,
        structured: { html, text: this.stripHTML(html) },
        createdAt: new Date().toISOString(),
        checksum: cs,
      };

      this.saveCurrentResult();

      // Hide "no results" message
      const noResults = document.getElementById("noResults");
      if (noResults) {
        noResults.style.display = "none";
      }

      this.showSuccess("Compliance guide generated successfully!");

      // Note: Usage counter is automatically incremented by backend
    } catch (error) {
      console.error("Generation error:", error);

      // Handle usage limit error from backend
      if (error.message && error.message.includes("30-report limit")) {
        const usageCheck = await this.checkUsageLimit();
        this.showLimitReachedAlert(usageCheck.count, usageCheck.limit);
        return;
      }

      this.showError(error.message || "Failed to generate compliance guide");
    } finally {
      this.setLoadingState(false);
    }
  }

  // ========================================================
  // STATE PERSISTENCE
  // ========================================================
  saveCurrentResult() {
    try {
      localStorage.setItem("currentResult", JSON.stringify(this.currentResult));
    } catch (e) {
      console.warn("Failed to save result to localStorage:", e);
    }
  }

  loadCurrentResult() {
    try {
      const raw = localStorage.getItem("currentResult");
      if (raw) {
        this.currentResult = JSON.parse(raw);
        if (this.currentResult?.structured?.html) {
          const resultsContainer = document.getElementById("resultsContainer");
          if (resultsContainer) {
            resultsContainer.innerHTML = this.currentResult.structured.html;
          }
          const noResults = document.getElementById("noResults");
          if (noResults) {
            noResults.style.display = "none";
          }
        }
      }
    } catch (e) {
      console.warn("Failed to load result from localStorage:", e);
    }
  }

  // ========================================================
  // ACTIONS (Export, Copy, Clear, Save, Load)
  // ========================================================
  bindActions() {
    const exportBtn = document.getElementById("exportPdfBtn");
    const copyBtn = document.getElementById("copyAllBtn");
    const clearBtn = document.getElementById("clearBtn");
    const saveBtn = document.getElementById("saveReportBtn");
    const loadBtn = document.getElementById("loadReportBtn");

    if (exportBtn) {
      exportBtn.addEventListener("click", () => this.handleExport());
    }
    if (copyBtn) {
      copyBtn.addEventListener("click", () => this.handleCopy());
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => this.handleClear());
    }
    if (saveBtn) {
      saveBtn.addEventListener("click", () => this.showSaveModal());
    }
    if (loadBtn) {
      loadBtn.addEventListener("click", () => this.showLoadModal());
    }
  }

  bindDropdownMenus() {
    const menuBtns = document.querySelectorAll(".menu-btn");

    menuBtns.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const dropdown = btn.parentElement;
        const menuContent = dropdown.querySelector(".menu-content");

        // Close all other dropdowns
        document.querySelectorAll(".menu-content.show").forEach((menu) => {
          if (menu !== menuContent) {
            menu.classList.remove("show");
          }
        });

        // Toggle this dropdown
        menuContent.classList.toggle("show");
      });
    });

    // Close dropdowns when clicking outside
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".menu-dropdown")) {
        document.querySelectorAll(".menu-content.show").forEach((menu) => {
          menu.classList.remove("show");
        });
      }
    });

    // Close dropdown when clicking menu item
    document.querySelectorAll(".menu-content button").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".menu-content.show").forEach((menu) => {
          menu.classList.remove("show");
        });
      });
    });
  }

  async handleExport() {
    if (!this.currentResult?.structured?.html) {
      this.showError(
        "Please generate a compliance report first before exporting."
      );
      return;
    }

    try {
      // Wrap HTML for PDF with header/footer and checksum
      const pdfHTML = this.wrapForPdf(
        this.currentResult.structured.html,
        this.currentResult
      );

      // Use existing pdf-export.js functionality
      if (window.exportAllResultsToPDF) {
        await window.exportAllResultsToPDF(
          [
            {
              html: pdfHTML,
              fileName: this.buildFileName(this.currentResult),
            },
          ],
          { mode: "single" }
        );
        this.showSuccess("PDF exported successfully!");
      } else {
        this.showError(
          "PDF export is temporarily unavailable. Please try again later."
        );
      }
    } catch (error) {
      console.error("Export error:", error);
      this.showError("We couldn't export your PDF. Please try again.");
    }
  }

  buildFileName(r) {
    const safe = (s) => String(s || "").replace(/[^a-z0-9-_]+/gi, "_");
    const date = new Date(r.createdAt || Date.now());
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${day}`;
    return `GrantGenie_${safe(r?.payload?.projectName)}_${safe(
      r?.payload?.grantType
    )}_${dateStr}.pdf`;
  }

  wrapForPdf(innerHTML, r) {
    const stamp = new Date(r.createdAt).toLocaleString();
    return `
            <div class="pdf-wrapper">
                <div class="pdf-header">
                    <div class="brand">GrantGenie</div>
                    <div class="tiny">Generated: ${stamp}</div>
                </div>
                ${innerHTML}
                <div class="footer">
                    GrantGenie • For informational purposes only. Not legal, tax, or financial advice.
                </div>
            </div>
        `;
  }

  handleCopy() {
    if (!this.currentResult?.structured?.text) {
      this.showError(
        "Please generate a compliance report first before copying."
      );
      return;
    }

    navigator.clipboard
      .writeText(this.currentResult.structured.text)
      .then(() => this.showSuccess("Results copied to clipboard!"))
      .catch(() =>
        this.showError("We couldn't copy to your clipboard. Please try again.")
      );
  }

  handleClear() {
    // Confirmation dialog to prevent accidental data loss
    if (
      !confirm(
        "Are you sure you want to clear the current results? This cannot be undone."
      )
    ) {
      return;
    }

    const resultsContainer = document.getElementById("resultsContainer");
    if (resultsContainer) {
      resultsContainer.innerHTML = "";
    }

    const noResults = document.getElementById("noResults");
    if (noResults) {
      noResults.style.display = "block";
    }

    this.currentResult = null;
    localStorage.removeItem("currentResult");

    this.showSuccess("Results cleared");
  }

  // ========================================================
  // UI HELPERS
  // ========================================================
  stripHTML(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || "";
  }

  setLoadingState(loading) {
    const submitBtn = document.getElementById("submitBtn");
    const submitText = document.getElementById("submitText");
    const loadingText = document.getElementById("loadingText");

    if (loading) {
      if (submitBtn) submitBtn.disabled = true;
      if (submitText) submitText.classList.add("hidden");
      if (loadingText) loadingText.classList.remove("hidden");
      this.lockForm(true);
    } else {
      if (submitBtn) submitBtn.disabled = !this.isAuthenticated;
      if (submitText) submitText.classList.remove("hidden");
      if (loadingText) loadingText.classList.add("hidden");
      this.lockForm(!this.isAuthenticated);
    }
  }

  showSuccess(message) {
    this.showToast(message, "success");
  }

  showError(message) {
    this.showToast(message, "error");
  }

  showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 16px 24px;
            border-radius: 8px;
            color: white;
            font-weight: 500;
            z-index: 10000;
            animation: slideIn 0.3s ease;
            background: ${
              type === "success"
                ? "#4DB6E7"
                : type === "error"
                ? "#F44336"
                : "#FFC107"
            };
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        `;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.animation = "slideOut 0.3s ease";
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  // ========================================================
  // SAVE/LOAD FUNCTIONALITY
  // ========================================================
  showSaveModal() {
    if (!this.currentResult) {
      this.showError("No report to save. Generate a report first.");
      return;
    }

    const modal = document.getElementById("saveModal");
    const reportNameInput = document.getElementById("reportName");
    const confirmBtn = document.getElementById("confirmSaveBtn");
    const cancelBtn = document.getElementById("cancelSaveBtn");
    const closeBtn = document.getElementById("saveModalClose");

    if (!modal) return;

    const suggestedName = this.generateReportName();
    if (reportNameInput) {
      reportNameInput.value = suggestedName;
    }

    modal.style.display = "block";
    if (reportNameInput) {
      reportNameInput.focus();
      reportNameInput.select();
    }

    const handleSave = async () => {
      const name = reportNameInput?.value.trim();
      if (!name) {
        this.showError("Please enter a report name");
        return;
      }
      await this.saveReportToDatabase(name);
      modal.style.display = "none";
    };

    const handleCancel = () => {
      modal.style.display = "none";
    };

    confirmBtn?.addEventListener("click", handleSave, { once: true });
    cancelBtn?.addEventListener("click", handleCancel, { once: true });
    closeBtn?.addEventListener("click", handleCancel, { once: true });

    reportNameInput?.addEventListener(
      "keypress",
      (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          handleSave();
        }
      },
      { once: true }
    );

    modal.addEventListener(
      "click",
      (e) => {
        if (e.target === modal) {
          handleCancel();
        }
      },
      { once: true }
    );
  }

  generateReportName() {
    if (!this.currentResult?.payload) return "Grant Proposal";

    const { projectName, grantType } = this.currentResult.payload;
    const parts = [];

    if (projectName) parts.push(projectName);
    if (grantType) parts.push(grantType);

    return parts.join(" - ") || "Grant Proposal";
  }

  async saveReportToDatabase(name) {
    try {
      if (!this.currentResult) {
        throw new Error("No report to save");
      }

      // Check for existing report with same name
      const listResponse = await fetch("/api/reports/list?toolkit=grantgenie", {
        headers: {
          ...this.getAuthHeaders(),
        },
      });

      if (listResponse.ok) {
        const reports = await listResponse.json();
        const existingReport = reports.find((r) => r.name === name);

        if (existingReport) {
          const confirmOverwrite = confirm(
            `A report named "${name}" already exists. Do you want to overwrite it?`
          );
          if (!confirmOverwrite) {
            return; // User cancelled, don't save
          }
        }
      }

      const payload = {
        name: name,
        entityName: this.currentResult.payload?.projectName || "",
        entityType: this.currentResult.payload?.organizationType || "",
        jurisdiction: this.currentResult.payload?.grantType || "",
        filingType: this.currentResult.payload?.grantType || "",
        deadline: "",
        htmlContent: this.currentResult.structured?.html || "",
        checksum: this.currentResult.checksum || "",
        metadata: JSON.stringify(this.currentResult.payload || {}),
        toolkitCode: "grantgenie",
      };

      const response = await fetch("/api/reports/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...this.getAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(
          error.error || "We couldn't save your report. Please try again."
        );
      }

      const result = await response.json();
      this.showSuccess(`Report "${name}" saved successfully!`);
      return result;
    } catch (error) {
      console.error("Save error:", error);
      this.showError(
        error.message || "We couldn't save your report. Please try again."
      );
      throw error;
    }
  }

  async showLoadModal() {
    const modal = document.getElementById("loadModal");
    const listContainer = document.getElementById("savedReportsList");
    const closeBtn = document.getElementById("loadModalClose");

    if (!modal || !listContainer) return;

    modal.style.display = "block";
    listContainer.innerHTML =
      '<div style="text-align: center; padding: 40px; color: rgb(var(--text-muted));">Loading saved reports...</div>';

    closeBtn?.addEventListener(
      "click",
      () => {
        modal.style.display = "none";
      },
      { once: true }
    );

    modal.addEventListener(
      "click",
      (e) => {
        if (e.target === modal) {
          modal.style.display = "none";
        }
      },
      { once: true }
    );

    try {
      const response = await fetch("/api/reports/list?toolkit=grantgenie", {
        headers: {
          ...this.getAuthHeaders(),
        },
      });
      if (!response.ok) {
        throw new Error(
          "We couldn't load your saved reports. Please try again."
        );
      }

      const reports = await response.json();

      if (!reports || reports.length === 0) {
        listContainer.innerHTML = `
                    <div style="text-align: center; padding: 40px; color: rgb(var(--text-muted));" data-testid="text-no-reports">
                        <p style="font-size: 18px; margin-bottom: 8px;">No saved reports yet</p>
                        <p style="font-size: 14px;">Generate and save a report to see it here</p>
                    </div>
                `;
        return;
      }

      const reportsHTML = reports
        .map((report) => {
          const createdDate = new Date(report.createdAt).toLocaleDateString();
          const createdTime = new Date(report.createdAt).toLocaleTimeString();

          return `
                    <div class="saved-report-item" data-report-id="${
                      report.id
                    }" data-testid="item-saved-report-${report.id}" 
                         style="border: 1px solid rgb(var(--border)); border-radius: 8px; padding: 16px; margin-bottom: 12px; background: rgb(var(--card));">
                        <div style="display: flex; justify-content: space-between; align-items: start; gap: 16px;">
                            <div style="flex: 1;">
                                <h3 style="margin: 0 0 8px 0; font-size: 16px; font-weight: 600; color: rgb(var(--text));" data-testid="text-report-name-${
                                  report.id
                                }">
                                    ${this.escapeHtml(report.name)}
                                </h3>
                                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; font-size: 13px; color: rgb(var(--text-secondary));">
                                    <div data-testid="text-report-entity-${
                                      report.id
                                    }">
                                        <strong>Project:</strong> ${this.escapeHtml(
                                          report.entityName || "N/A"
                                        )}
                                    </div>
                                    <div data-testid="text-report-jurisdiction-${
                                      report.id
                                    }">
                                        <strong>Organization:</strong> ${this.escapeHtml(
                                          report.entityType || "N/A"
                                        )}
                                    </div>
                                    <div data-testid="text-report-filing-${
                                      report.id
                                    }">
                                        <strong>Grant Type:</strong> ${this.escapeHtml(
                                          report.filingType || "N/A"
                                        )}
                                    </div>
                                    <div data-testid="text-report-date-${
                                      report.id
                                    }">
                                        <strong>Created:</strong> ${createdDate} ${createdTime}
                                    </div>
                                </div>
                            </div>
                            <div style="display: flex; gap: 8px; flex-shrink: 0;">
                                <button 
                                    class="action-btn load-report-btn" 
                                    data-report-id="${report.id}"
                                    data-testid="button-load-report-${
                                      report.id
                                    }"
                                    title="Load this report"
                                >
                                    Load
                                </button>
                                <button 
                                    class="clear-btn delete-report-btn" 
                                    data-report-id="${report.id}"
                                    data-testid="button-delete-report-${
                                      report.id
                                    }"
                                    title="Delete this report"
                                    style="padding: 8px 16px;"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    </div>
                `;
        })
        .join("");

      listContainer.innerHTML = reportsHTML;

      listContainer.querySelectorAll(".load-report-btn").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          const reportId = e.target.getAttribute("data-report-id");
          await this.loadReportFromDatabase(reportId);
          modal.style.display = "none";
        });
      });

      listContainer.querySelectorAll(".delete-report-btn").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          const reportId = e.target.getAttribute("data-report-id");
          if (confirm("Are you sure you want to delete this report?")) {
            await this.deleteReport(reportId);
            await this.showLoadModal();
          }
        });
      });
    } catch (error) {
      console.error("Load modal error:", error);
      listContainer.innerHTML = `
                <div style="text-align: center; padding: 40px; color: rgb(var(--error));" data-testid="text-load-error">
                    <p style="font-size: 16px; margin-bottom: 8px;">We couldn't load your saved reports</p>
                    <p style="font-size: 14px;">Please check your connection and try again.</p>
                </div>
            `;
    }
  }

  async loadReportFromDatabase(id) {
    try {
      const response = await fetch(`/api/reports/${id}`, {
        headers: {
          ...this.getAuthHeaders(),
        },
      });
      if (!response.ok) {
        throw new Error("We couldn't load this report. Please try again.");
      }

      const report = await response.json();

      const resultsContainer = document.getElementById("resultsContainer");
      if (resultsContainer && report.htmlContent) {
        resultsContainer.innerHTML = report.htmlContent;
      }

      const noResults = document.getElementById("noResults");
      if (noResults) {
        noResults.style.display = "none";
      }

      let metadata = {};
      try {
        metadata = JSON.parse(report.metadata || "{}");
      } catch (e) {
        console.warn("Failed to parse metadata:", e);
      }

      this.currentResult = {
        id: report.id,
        payload: metadata,
        structured: {
          html: report.htmlContent,
          text: this.stripHTML(report.htmlContent),
        },
        createdAt: report.createdAt,
        checksum: report.checksum,
      };

      this.saveCurrentResult();
      this.showSuccess(`Report "${report.name}" loaded successfully!`);
    } catch (error) {
      console.error("Load error:", error);
      this.showError(
        error.message || "We couldn't load this report. Please try again."
      );
    }
  }

  async deleteReport(id) {
    try {
      const response = await fetch(`/api/reports/${id}`, {
        method: "DELETE",
        headers: {
          ...this.getAuthHeaders(),
        },
      });

      if (!response.ok) {
        throw new Error("We couldn't delete this report. Please try again.");
      }

      this.showSuccess("Report deleted successfully");
    } catch (error) {
      console.error("Delete error:", error);
      this.showError(
        error.message || "We couldn't delete this report. Please try again."
      );
    }
  }
}

// =====================================================
// INITIALIZE ON PAGE LOAD
// =====================================================
document.addEventListener("DOMContentLoaded", () => {
  window.themeManager = new ThemeManager();
  window.complianceToolkit = new ComplianceToolkit();
});
