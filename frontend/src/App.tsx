
import ProvisioningConsole from './ProvisioningConsole';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Inbox,
  Pencil,
  Bell,
  Check,
  ChevronDown,
  Circle,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Eye,
  FilePlus,
  GitBranch,
  Layers,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  Plus,
  Search,
  Server,
  Sun,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import { type ParsedOpenApiSpec } from "./openApiParser";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  api as apiClient,
  type BackendHealth,
  type CreateRequestInput,
  type RequestSummary,
  type ResourceCatalog,
  type PublishedApi,
} from "./api";
import PolicyBuilder from "./PolicyBuilder";
import "./App.css";

type Page =
  | 'home'
  | 'catalog'
  | 'create'
  | 'requests'
  | 'publish'
  | 'resources'
  | 'approve'
  | 'provisioning';

type AuthType =
  | "API Key"
  | "Basic Authentication"
  | "OAuth 2.0"
  | "JWT";

type SidebarIconName =
  | "dashboard"
  | "create"
  | "publish"
  | "resources"
  | "approve"
  | "requests"
  | "proxies"
  | "products"
  | "consumers"
  | "servers"
  | "flows";

const sidebarIcons: Record<SidebarIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  create: Plus,
  publish: Upload,
  resources: Eye,
  approve: CircleCheck,
  requests: ClipboardList,
  proxies: Layers,
  products: Package,
  consumers: Users,
  servers: Server,
  flows: GitBranch,
};

function SidebarIcon({ name }: { name: SidebarIconName }) {
  const Icon = sidebarIcons[name];
  return <Icon className="nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" />;
}

const steps = [
  "Upload & Validate YAML",
  "API Details",
  "Framework or Policies",
  "Product & Developer App",
  "Target & Backend",
  "Review & Submit",
];

const homeCardIcons: LucideIcon[] = [FilePlus, Upload, Eye, CircleCheck];

const unsavedChangesMessage = "Save your changes before continuing.";

// The signed-in user. This portal has no login yet, so this is a placeholder: set your name and email here.
const portalUser: { name: string; email: string | null } = { name: "Portal user", email: null };
const portalUserInitials = portalUser.name
  .split(/s+/)
  .filter(Boolean)
  .map((part) => part[0])
  .join("")
  .slice(0, 2)
  .toUpperCase();

// Empty state used inside tables: icon, short message and an optional action.
function TableEmpty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="table-empty">
      <Inbox size={28} strokeWidth={1.6} aria-hidden="true" />
      <strong>{title}</strong>
      <span>{text}</span>
      {action}
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [resourceView, setResourceView] = useState<string | null>(null);
  const [publishedApis, setPublishedApis] = useState<PublishedApi[]>([]);
  const [publishedSelection, setPublishedSelection] = useState<PublishedApi | null>(null);
  const [publishedSpec, setPublishedSpec] = useState<ParsedOpenApiSpec | null>(null);
  const [publishProduct, setPublishProduct] = useState("");
  const [publishTitle, setPublishTitle] = useState("");
  const [publishDescription, setPublishDescription] = useState("");
  const [publishSpec, setPublishSpec] = useState("");
  const [publishFile, setPublishFile] = useState("");
  const [publishError, setPublishError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [step, setStep] = useState(0);
  const [previewContainer, setPreviewContainer] = useState<HTMLDivElement | null>(null);
  const [policyEditorContainer, setPolicyEditorContainer] = useState<HTMLDivElement | null>(null);
  const [securityApproach, setSecurityApproach] = useState<"framework" | "policies" | "">("framework");
  const [policyAuthMethods, setPolicyAuthMethods] = useState<AuthType[]>(["API Key"]);
  const [expandedAuthPolicies, setExpandedAuthPolicies] = useState<AuthType[]>(["API Key"]);
  const [authPolicyNames, setAuthPolicyNames] = useState<Record<AuthType, { policyName: string; displayName: string }>>({
    "API Key": { policyName: "Verify-API-Key", displayName: "Verify API Key" },
    "Basic Authentication": { policyName: "Basic-Authentication", displayName: "Basic Authentication" },
    "OAuth 2.0": { policyName: "OAuth-v2", displayName: "OAuth 2.0" },
    JWT: { policyName: "Verify-JWT", displayName: "Verify JWT" },
  });
  const [frameworkRules, setFrameworkRules] = useState<Record<string, AuthType>>({});
  const [frameworkBulkAuth, setFrameworkBulkAuth] = useState<"" | "none" | AuthType>("");
  const [frameworkQuota, setFrameworkQuota] = useState("");
  const [frameworkTrafficEnabled, setFrameworkTrafficEnabled] = useState(false);
  const [frameworkQuotaUnit, setFrameworkQuotaUnit] = useState("day");
  const [frameworkQuotaInterval, setFrameworkQuotaInterval] = useState("1");
  const [frameworkSpike, setFrameworkSpike] = useState("");
  const [frameworkSpikeUnit, setFrameworkSpikeUnit] = useState("minute");
  const [frameworkCors, setFrameworkCors] = useState(false);
  const [frameworkCorsOrigins, setFrameworkCorsOrigins] = useState("");
  const [frameworkCorsMethods, setFrameworkCorsMethods] = useState("");
  const [frameworkCorsHeaders, setFrameworkCorsHeaders] = useState("");
  const [frameworkCorsCredentials, setFrameworkCorsCredentials] = useState(false);
  // On phones the sidebar starts hidden and opens as an overlay from the menu button.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => window.matchMedia("(max-width: 900px)").matches
  );
  const [darkMode, setDarkMode] = useState(false);
  const [openTopMenu, setOpenTopMenu] = useState<"notifications" | "profile" | null>(null);
  const topMenuRef = useRef<HTMLDivElement>(null);
  const methodsDropdownRef = useRef<HTMLLabelElement>(null);
  const [notice, setNoticeText] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const setNotice = (message: string, isError = true) => {
    setNoticeText(message);
    setNoticeIsError(Boolean(message) && isError);
  };
  const [catalogQuery, setCatalogQuery] = useState("");
  const [methodsDropdownOpen, setMethodsDropdownOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState("");
  const [resourcesLoaded, setResourcesLoaded] = useState(false);
  const [resourceLoadError, setResourceLoadError] = useState("");
  // Command palette (Ctrl+K / Cmd+K): a centred page search.
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        setPaletteQuery("");
        setPaletteIndex(0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const [requestSort, setRequestSort] = useState<{ key: "id" | "apiName" | "status"; dir: "asc" | "desc" }>({ key: "id", dir: "asc" });
  const [searchOpen, setSearchOpen] = useState(false);

  // Each wizard step is a new screen. Reset the document position after React
  // has rendered it so users always begin at the top of that step.
  useEffect(() => {
    if (page === "create") {
      document.querySelector("main")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [page, step]);

  useEffect(() => {
    if (!openTopMenu) return;

    const closeMenu = (event: MouseEvent) => {
      if (!topMenuRef.current?.contains(event.target as Node)) {
        setOpenTopMenu(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenTopMenu(null);
    };

    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openTopMenu]);

  useEffect(() => {
    if (!methodsDropdownOpen) return;
    const closeDropdown = (event: MouseEvent) => {
      if (!methodsDropdownRef.current?.contains(event.target as Node)) {
        setMethodsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", closeDropdown);
    return () => document.removeEventListener("mousedown", closeDropdown);
  }, [methodsDropdownOpen]);

  // YAML
  const [fileName, setFileName] = useState("");
  const [yaml, setYaml] = useState("");
  const [valid, setValid] = useState(false);
  const [parsedSpec, setParsedSpec] = useState<ParsedOpenApiSpec | null>(null);
  const frameworkOperations = parsedSpec?.resources.flatMap((resource) => resource.operations.filter((operation) => operation.enabled).map((operation) => ({ method: operation.method.toUpperCase(), path: resource.path }))) ?? [];
  const ruleKey = (method: string, path: string) => JSON.stringify([method, path]);
  const frameworkConfiguredRules = frameworkOperations.filter(({ method, path }) => frameworkRules[ruleKey(method, path)]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // API details
  const [api, setApi] = useState("");
  const [display, setDisplay] = useState("");
  const [basePath, setBasePath] = useState("");
  const [version, setVersion] = useState("");
  const [description, setDescription] = useState("");
  const [env, setEnv] = useState("");
  // Real environment names come from the backend (Apigee orgs are not always dev/test/stage/prod).
  const [environmentsLoaded, setEnvironmentsLoaded] = useState(false);
  const [environments, setEnvironments] = useState<string[]>([]);
  const [owningTeam, setOwningTeam] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [detailsValidationAttempted, setDetailsValidationAttempted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [sectionError, setSectionError] = useState<{ id: string; message: string } | null>(null);
  const [isEditingOperations, setIsEditingOperations] = useState(false);
  const [isEditingProduct, setIsEditingProduct] = useState(false);
  const [isEditingDeveloper, setIsEditingDeveloper] = useState(false);
  const [isEditingApp, setIsEditingApp] = useState(false);
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [productValidationAttempted, setProductValidationAttempted] = useState(false);
  const [appValidationAttempted, setAppValidationAttempted] = useState(false);
  const [targetValidationAttempted, setTargetValidationAttempted] = useState(false);
  const [isEditingPolicies, setIsEditingPolicies] = useState(false);
  const [policyEditorEnabled, setPolicyEditorEnabled] = useState(false);
  const [frameworkEditorEnabled, setFrameworkEditorEnabled] = useState(false);

  // Consumer and authentication
  const [consumer, setConsumer] = useState("Internal");
  const [auth, setAuth] = useState<AuthType>("API Key");

  // API Key configuration
  const [apiKeyHeader, setApiKeyHeader] = useState("x-api-key");

  // Basic Authentication configuration
  const [basicAuthService, setBasicAuthService] = useState("");
  const [basicAuthSecretReference, setBasicAuthSecretReference] = useState("");

  // OAuth configuration
  const [oauthGrant, setOauthGrant] = useState("Client Credentials");
  const [oauthScopes, setOauthScopes] = useState("");
  const [oauthTokenPath, setOauthTokenPath] = useState(
    "/oauth/token"
  );

  // JWT configuration
  const [jwtIssuer, setJwtIssuer] = useState("");
  const [jwtAudience, setJwtAudience] = useState("");
  const [jwtAlgorithm, setJwtAlgorithm] = useState("RS256");
  const [jwksUrl, setJwksUrl] = useState("");

  // API Product
  const [productMode, setProductMode] = useState("new");
  const [productName, setProductName] = useState("");
  const [productDisplayName, setProductDisplayName] = useState("");
  const [existingProduct, setExistingProduct] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productSpace, setProductSpace] = useState("");
  const [productEnvironment, setProductEnvironment] = useState("");
  const [productAccess, setProductAccess] = useState("");
  const [productApproval, setProductApproval] = useState("");
  const [productProxy, setProductProxy] = useState("");
  const [productResourcePath, setProductResourcePath] = useState("/**");
  const [productMethods, setProductMethods] = useState("");
  const [productQuotaLimit, setProductQuotaLimit] = useState("1000");
  const [productQuotaInterval, setProductQuotaInterval] = useState("1");
  const [productQuotaUnit, setProductQuotaUnit] = useState("");
  const [productOauthScopes, setProductOauthScopes] = useState("");

  // Developer
  const [developerMode, setDeveloperMode] = useState("new");
  const [developerFirstName, setDeveloperFirstName] = useState("");
  const [developerLastName, setDeveloperLastName] = useState("");
  const [developerName, setDeveloperName] = useState("");
  const [developerEmail, setDeveloperEmail] = useState("");
  const [developerValidationAttempted, setDeveloperValidationAttempted] = useState(false);
  const [existingDeveloper, setExistingDeveloper] = useState("");

  // Developer App
  const [appMode, setAppMode] = useState("new");
  const [appName, setAppName] = useState("");
  const [appDisplayName, setAppDisplayName] = useState("");
  const [existingApp, setExistingApp] = useState("");
  const [developerApps, setDeveloperApps] = useState<string[]>([]);
  const [developerAppsLoading, setDeveloperAppsLoading] = useState(false);
  const [developerAppsError, setDeveloperAppsError] = useState("");
  const [appsWithOwners, setAppsWithOwners] = useState<Array<{ name: string; email: string }>>([]);
  const [appsWithOwnersLoading, setAppsWithOwnersLoading] = useState(false);
  const [appsWithOwnersError, setAppsWithOwnersError] = useState("");

  // Target configuration
  const [targetMode, setTargetMode] = useState("existing");
  const [target, setTarget] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [backend, setBackend] = useState("");
  const [targetPort, setTargetPort] = useState("443");
  const [targetProtocol, setTargetProtocol] = useState("HTTPS");
  const [targetSsl, setTargetSsl] = useState(true);

  // Policy configuration
  const [policyConfig, setPolicyConfig] = useState<Record<string, any>>(
    {}
  );

  const [requestId, setRequestId] = useState("");
  // ID of the draft currently open in the wizard; saving updates it instead of creating a new one.
  const [draftId, setDraftId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [validating, setValidating] = useState(false);
  const [requests, setRequests] = useState<RequestSummary[]>([]);

  useEffect(() => {
    if (page !== "resources" && page !== "publish") return;
    apiClient.publishedApis().then(setPublishedApis).catch((error: unknown) => setPublishError(error instanceof Error ? error.message : "Unable to load published APIs."));
  }, [page]);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [backendInfo, setBackendInfo] = useState<BackendHealth | null>(null);
  const [resources, setResources] = useState<ResourceCatalog>({
    proxies: [],
    basePaths: [],
    targets: [],
    products: [],
    developers: [],
    apps: [],
    sharedFlows: {},
  });

  const existingProxies = resources.proxies;
  const targets = resources.targets;
  const existingProducts = resources.products;
  const existingDevelopers = resources.developers;
  const existingApps = resources.apps;
  const proxyOptions = Array.from(new Set([...existingProxies, api].filter(Boolean))).sort();
  const methodOptions = ["GET", "PATCH", "POST", "PUT", "DELETE", "HEAD", "CONNECT", "OPTIONS", "TRACE"];
  const selectedProductMethods = productMethods.split(",").map((method) => method.trim()).filter(Boolean);
  const effectiveAuth = securityApproach === "policies" ? (policyAuthMethods[0] ?? "") : auth;
  const hasName = (list: string[], value: string) => Boolean(value.trim()) && list.some((item) => item.trim().toLowerCase() === value.trim().toLowerCase());
  const duplicatePath = Boolean(basePath.trim()) && resources.basePaths.some((path) => (path.trim().replace(/\/+$/, "") || "/") === (basePath.trim().replace(/\/+$/, "") || "/"));

  // Backend health (and which provisioning mode it runs in) on startup.
  useEffect(() => {
    apiClient
      .health()
      .then((info) => {
        setBackendOnline(true);
        setBackendInfo(info);
      })
      .catch(() => setBackendOnline(false));
  }, []);

  // Environments that actually exist in the Apigee org.
  useEffect(() => {
    apiClient
      .environments()
      .then((list) => {
        if (list.length === 0) return;
        setEnvironments(list);
        setEnv((current) => (list.includes(current) ? current : list[0]));
        setProductEnvironment((current) => (list.includes(current) ? current : ""));
      })
      .catch((error: unknown) =>
        setNotice(
          error instanceof Error ? error.message : "Could not load environments."
        )
      )
      .finally(() => setEnvironmentsLoaded(true));
  }, []);

  // Dropdown catalogue (live from Apigee when the backend runs in apigee mode).
  useEffect(() => {
    // Wait until the real environment names are known, otherwise we ask Apigee about a "dev" that may not exist.
    if (!environmentsLoaded || !env) return;
    let cancelled = false;
    setResourcesLoaded(false);
    setResourceLoadError("");
    apiClient
      .resources(env)
      .then((catalog) => {
        if (cancelled) return;
        setResources(catalog);
        setExistingProduct((current) => catalog.products.includes(current) ? current : "");
        setExistingDeveloper((current) => catalog.developers.includes(current) ? current : "");
        setTarget((current) => catalog.targets.includes(current) ? current : "");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setResourceLoadError(error instanceof Error ? error.message : "Could not load Apigee resources.");
        setResources({ proxies: [], basePaths: [], targets: [], products: [], developers: [], apps: [], sharedFlows: {} });
        setNotice(error instanceof Error ? error.message : "Could not load Apigee resources.");
      })
      .finally(() => { if (!cancelled) setResourcesLoaded(true); });
    return () => { cancelled = true; };
  }, [env, environmentsLoaded]);

  useEffect(() => {
    let cancelled = false;
    setDeveloperApps([]);
    setDeveloperAppsError("");
    if (developerMode !== "existing" || !existingDeveloper) {
      setDeveloperAppsLoading(false);
      return;
    }
    setDeveloperAppsLoading(true);
    apiClient.developerApps(existingDeveloper)
      .then((apps) => { if (!cancelled) setDeveloperApps(apps); })
      .catch((error: unknown) => { if (!cancelled) setDeveloperAppsError(error instanceof Error ? error.message : "Could not load developer apps."); })
      .finally(() => { if (!cancelled) setDeveloperAppsLoading(false); });
    return () => { cancelled = true; };
  }, [developerMode, existingDeveloper]);

  useEffect(() => {
    if (appMode !== "existing") return;
    let cancelled = false;
    setAppsWithOwnersLoading(true);
    setAppsWithOwnersError("");
    apiClient.developerAppsWithOwners()
      .then((apps) => { if (!cancelled) setAppsWithOwners(apps); })
      .catch((error: unknown) => { if (!cancelled) { setAppsWithOwners([]); setAppsWithOwnersError(error instanceof Error ? error.message : "Could not load developer apps."); } })
      .finally(() => { if (!cancelled) setAppsWithOwnersLoading(false); });
    return () => { cancelled = true; };
  }, [appMode]);

  // Refresh request history whenever the page is opened.
  useEffect(() => {
    if (page !== "requests" && page !== "approve" && page !== "home" && page !== "resources") return;
    apiClient
      .listRequests()
      .then(setRequests)
      .catch((error: unknown) =>
        setNotice(
          error instanceof Error ? error.message : "Unable to load requests."
        )
      );
  }, [page]);

  const buildRequestInput = (submitNow: boolean): CreateRequestInput => ({
    submit: submitNow,
    wizardStep: step,
    apiName: api,
    displayName: display,
    environment: env,
    basePath,
    version,
    description,
    specFileName: fileName,
    specContent: yaml,
    consumer,
    authType: effectiveAuth,
    authConfig:
      effectiveAuth === "API Key"
        ? { header: apiKeyHeader }
        : effectiveAuth === "Basic Authentication"
          ? {
              verificationEndpoint: basicAuthService,
              secretReference: basicAuthSecretReference,
            }
          : effectiveAuth === "OAuth 2.0"
            ? {
                grant: oauthGrant,
                scopes: oauthScopes,
                tokenPath: oauthTokenPath,
              }
            : {
                issuer: jwtIssuer,
                audience: jwtAudience,
                algorithm: jwtAlgorithm,
                jwksUrl,
              },
    product:
      productMode === "new"
        ? {
            mode: "new",
            name: productName,
            displayName: productDisplayName,
            description: productDescription,
            space: productSpace,
            environment: productEnvironment,
            access: productAccess,
            approval: productApproval,
            apiProxy: productProxy,
            resourcePath: productResourcePath,
            methods: productMethods,
            quotaLimit: productQuotaLimit,
            quotaInterval: productQuotaInterval,
            quotaUnit: productQuotaUnit,
            oauthScopes: productOauthScopes,
          }
        : { mode: "existing", name: existingProduct, apiProxy: api, resourcePath: productResourcePath, methods: productMethods },
    developer:
      developerMode === "new"
        ? {
            mode: "new",
            name: developerName,
            firstName: developerFirstName,
            lastName: developerLastName,
            email: developerEmail,
          }
        : { mode: "existing", name: existingDeveloper, email: existingDeveloper },
    developerApp:
      appMode === "new"
        ? { mode: "new", name: appName, displayName: appDisplayName }
        : { mode: "existing", name: existingApp },
    target:
      targetMode === "new"
        ? {
            mode: "new",
            name: newTarget,
            host: backend,
            port: targetPort,
            protocol: targetProtocol,
            sslEnabled: targetSsl,
          }
        : { mode: "existing", name: target },
    policies: { ...policyConfig, wizardSecurity: { approach: securityApproach, authMethods: policyAuthMethods, authPolicyNames, authenticationRules: frameworkConfiguredRules.map(({ method, path }) => ({ method, url: path, securityMechanism: frameworkRules[ruleKey(method, path)] })), authConfigurations: { apiKeyHeader, basicAuthService, basicAuthSecretReference, oauthGrant, oauthScopes, oauthTokenPath, jwtIssuer, jwtAudience, jwtAlgorithm, jwksUrl }, trafficEnabled: frameworkTrafficEnabled, quota: frameworkQuota, quotaUnit: frameworkQuotaUnit, quotaConfiguration: { interval: frameworkQuotaInterval }, spike: frameworkSpike, spikeUnit: frameworkSpikeUnit, cors: frameworkCors, corsConfiguration: { origins: frameworkCorsOrigins, methods: frameworkCorsMethods, headers: frameworkCorsHeaders, allowCredentials: frameworkCorsCredentials } } },
  });

  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    placeholder = "",
    type = "text",
    disabled = false,
    error: string | null = null
  ) => (
    <label className={`field${error ? " has-error" : ""}`}>
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
      />
      {error && <small className="field-error"><CircleAlert size={14} aria-hidden="true" /> {error}</small>}
    </label>
  );

  const developerField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    placeholder: string,
    type: string,
    error: string | null
  ) => (
    <label className={`field${error ? " has-error" : ""}`}>
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={!isEditingDeveloper}
        aria-invalid={Boolean(error)}
      />
      {error && <small className="field-error"><CircleAlert size={14} aria-hidden="true" /> {error}</small>}
    </label>
  );

  const select = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: string[],
    disabled = false,
    error: string | null = null
  ) => (
    <label className={`field${error ? " has-error" : ""}`}>
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="" disabled>{`Select ${label.replace(" *", "")}`}</option>
        {options.length === 0 && <option value="" disabled>No live resources available</option>}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      {error && <small className="field-error"><CircleAlert size={14} aria-hidden="true" /> {error}</small>}
    </label>
  );

  const toggleProductMethod = (method: string) => {
    setProductMethods(
      selectedProductMethods.includes(method)
        ? selectedProductMethods.filter((value) => value !== method).join(", ")
        : [...selectedProductMethods, method].join(", ")
    );
  };

  // Page header row: title on the left, optional primary action and the org chip on the right.
  const title = (heading: string, subtitle: string, action?: ReactNode) => (
    <div className="heading">
      <div>
        <small>APIGEE DEVELOPER PORTAL</small>
        <h1>{heading}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="heading-actions">
        {action}
        <span className="env">
          Environment · <strong>{env.toUpperCase() || "—"}</strong>
        </span>
      </div>
    </div>
  );

  const choose = (
    value: string,
    setValue: (value: string) => void
  ) => (
    <div className="choose">
      <button
        type="button"
        className={value === "new" ? "picked" : ""}
        onClick={() => setValue("new")}
      >
        + Create New
      </button>

      <button
        type="button"
        className={value === "existing" ? "picked" : ""}
        onClick={() => setValue("existing")}
      >
        Choose Existing
      </button>
    </div>
  );

  const panel = (children: ReactNode, extra = "") => (
    <section className={`panel ${extra}`}>
      {children}
    </section>
  );

  // On phones the sidebar is an overlay: close it once a page is chosen.
  const closeSidebarOnSmallScreen = () => {
    if (window.matchMedia("(max-width: 900px)").matches) setSidebarCollapsed(true);
  };

  const goCreate = () => {
    setPage("create");
    setStep(0);
    setDraftId(null);
    setNotice("");
    closeSidebarOnSmallScreen();
  };

  // Reopens a saved draft: fills every wizard field from the stored payload and
  // goes to the step where the draft was saved.
  const resumeDraft = async (id: string) => {
    const textOf = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
    const recordOf = (value: unknown): Record<string, any> =>
      typeof value === "object" && value !== null ? (value as Record<string, any>) : {};
    setNotice("");
    try {
      const detail = await apiClient.getRequest(id);
      const p = detail.payload;
      if (!p || !p.specContent) {
        setNotice(`Draft ${id} has no OpenAPI document saved, so it cannot be reopened.`);
        return;
      }
      const product = recordOf(p.product);
      const developer = recordOf(p.developer);
      const developerApp = recordOf(p.developerApp);
      const target = recordOf(p.target);
      const authConfig = recordOf(p.authConfig);
      // Re-validate the stored document so the upload step shows it as parsed.
      const parsed = await apiClient.validateSpec(p.specContent);

      setYaml(p.specContent);
      setFileName(textOf(p.specFileName));
      setParsedSpec(parsed);
      setValidationErrors([]);
      setValid(true);

      setApi(textOf(p.apiName));
      setDisplay(textOf(p.displayName));
      setBasePath(textOf(p.basePath));
      setVersion(textOf(p.version));
      setDescription(textOf(p.description));
      setEnv(textOf(p.environment));
      setConsumer(textOf(p.consumer, "Internal"));
      setAuth(textOf(p.authType, "API Key") as AuthType);
      setApiKeyHeader(textOf(authConfig.header, "x-api-key"));
      setBasicAuthService(textOf(authConfig.verificationEndpoint));
      setBasicAuthSecretReference(textOf(authConfig.secretReference));
      setOauthGrant(textOf(authConfig.grant, "Client Credentials"));
      setOauthScopes(textOf(authConfig.scopes));
      setOauthTokenPath(textOf(authConfig.tokenPath));
      setJwtIssuer(textOf(authConfig.issuer));
      setJwtAudience(textOf(authConfig.audience));
      setJwtAlgorithm(textOf(authConfig.algorithm, "RS256"));
      setJwksUrl(textOf(authConfig.jwksUrl));

      setProductMode(textOf(product.mode, "new"));
      setExistingProduct(product.mode === "existing" ? textOf(product.name) : "");
      setProductName(textOf(product.name));
      setProductDisplayName(textOf(product.displayName));
      setProductDescription(textOf(product.description));
      setProductSpace(textOf(product.space));
      setProductEnvironment(textOf(product.environment));
      setProductAccess(textOf(product.access));
      setProductApproval(textOf(product.approval));
      setProductProxy(textOf(product.apiProxy));
      setProductResourcePath(textOf(product.resourcePath, "/**"));
      setProductMethods(textOf(product.methods));
      setProductQuotaLimit(textOf(product.quotaLimit, "1000"));
      setProductQuotaInterval(textOf(product.quotaInterval, "1"));
      setProductQuotaUnit(textOf(product.quotaUnit));
      setProductOauthScopes(textOf(product.oauthScopes));

      setDeveloperMode(textOf(developer.mode, "new"));
      setExistingDeveloper(developer.mode === "existing" ? textOf(developer.name) : "");
      setDeveloperName(textOf(developer.name));
      setDeveloperFirstName(textOf(developer.firstName));
      setDeveloperLastName(textOf(developer.lastName));
      setDeveloperEmail(textOf(developer.email));

      setAppMode(textOf(developerApp.mode, "new"));
      setExistingApp(developerApp.mode === "existing" ? textOf(developerApp.name) : "");
      setAppName(textOf(developerApp.name));
      setAppDisplayName(textOf(developerApp.displayName));

      setTargetMode(textOf(target.mode, "existing"));
      setTarget(target.mode === "existing" ? textOf(target.name) : "");
      setNewTarget(textOf(target.name));
      setBackend(textOf(target.host));
      setTargetPort(textOf(target.port, "443"));
      setTargetProtocol(textOf(target.protocol, "HTTPS"));
      setTargetSsl(target.sslEnabled !== false);

      setPolicyConfig(recordOf(p.policies));
      const savedSecurity = recordOf(recordOf(p.policies).wizardSecurity);
      const savedAuthConfigurations = recordOf(savedSecurity.authConfigurations);
      const validMethods: AuthType[] = ["API Key", "OAuth 2.0", "JWT", "Basic Authentication"];
      const savedPolicyNames = recordOf(savedSecurity.authPolicyNames);
      setAuthPolicyNames((current) => Object.fromEntries(validMethods.map((method) => {
        const saved = recordOf(savedPolicyNames[method]);
        return [method, { policyName: textOf(saved.policyName, current[method].policyName), displayName: textOf(saved.displayName, current[method].displayName) }];
      })) as Record<AuthType, { policyName: string; displayName: string }>);
      const restoredRules: Record<string, AuthType> = {};
      if (Array.isArray(savedSecurity.authenticationRules)) savedSecurity.authenticationRules.forEach((entry: unknown) => {
        const rule = recordOf(entry);
        const method = textOf(rule.method).toUpperCase();
        const path = textOf(rule.url);
        if (method && path && validMethods.includes(rule.securityMechanism as AuthType)) restoredRules[ruleKey(method, path)] = rule.securityMechanism as AuthType;
      });
      setFrameworkRules(restoredRules);
      setFrameworkBulkAuth("");
      setPolicyAuthMethods(Array.isArray(savedSecurity.authMethods) ? savedSecurity.authMethods.filter((value: unknown): value is AuthType => validMethods.includes(value as AuthType)) : [textOf(p.authType, "API Key") as AuthType]);
      if (savedSecurity.authConfigurations) {
        setApiKeyHeader(textOf(savedAuthConfigurations.apiKeyHeader, "x-api-key"));
        setBasicAuthService(textOf(savedAuthConfigurations.basicAuthService));
        setBasicAuthSecretReference(textOf(savedAuthConfigurations.basicAuthSecretReference));
        setOauthGrant(textOf(savedAuthConfigurations.oauthGrant, "Client Credentials"));
        setOauthScopes(textOf(savedAuthConfigurations.oauthScopes));
        setOauthTokenPath(textOf(savedAuthConfigurations.oauthTokenPath));
        setJwtIssuer(textOf(savedAuthConfigurations.jwtIssuer));
        setJwtAudience(textOf(savedAuthConfigurations.jwtAudience));
        setJwtAlgorithm(textOf(savedAuthConfigurations.jwtAlgorithm, "RS256"));
        setJwksUrl(textOf(savedAuthConfigurations.jwksUrl));
      }
      setSecurityApproach(savedSecurity.approach === "framework" ? "framework" : "policies");
      setFrameworkQuota(textOf(savedSecurity.quota));
      setFrameworkTrafficEnabled(typeof savedSecurity.trafficEnabled === "boolean" ? savedSecurity.trafficEnabled : Boolean(savedSecurity.quota || savedSecurity.spike));
      setFrameworkQuotaUnit(textOf(savedSecurity.quotaUnit, "day"));
      const savedQuotaConfiguration = recordOf(savedSecurity.quotaConfiguration);
      setFrameworkQuotaInterval(textOf(savedQuotaConfiguration.interval, "1"));
      setFrameworkSpike(textOf(savedSecurity.spike));
      setFrameworkSpikeUnit(textOf(savedSecurity.spikeUnit, "minute"));
      setFrameworkCors(savedSecurity.cors === true);
      const savedCorsConfiguration = recordOf(savedSecurity.corsConfiguration);
      setFrameworkCorsOrigins(textOf(savedCorsConfiguration.origins));
      setFrameworkCorsMethods(textOf(savedCorsConfiguration.methods));
      setFrameworkCorsHeaders(textOf(savedCorsConfiguration.headers));
      setFrameworkCorsCredentials(savedCorsConfiguration.allowCredentials === true);

      setIsEditingDetails(false);
      setIsEditingOperations(false);
      setIsEditingProduct(false);
      setIsEditingDeveloper(false);
      setIsEditingApp(false);
      setIsEditingTarget(false);
      setIsEditingPolicies(false);
      setPolicyEditorEnabled(false);
      setFrameworkEditorEnabled(false);
      setSectionError(null);

      setDraftId(detail.id);
      setRequestId("");
      const savedStep = Math.min(5, Math.max(0, Number(p.wizardStep ?? 0)));
      setStep(savedSecurity.approach ? savedStep : ([0, 1, 3, 4, 2, 5][savedStep] ?? 0));
      setPage("create");
      setNotice(`Draft ${detail.id} reopened.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `Unable to open draft ${id}.`);
    }
  };

  const next = () => {
    setSectionError(null);
    const showRequiredError = (editorId: string, message: string) => {
      setSectionError({ id: editorId, message });
      setNotice("");
      requestAnimationFrame(() => {
        document.getElementById(editorId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };
    if (step === 0 && (!valid || !parsedSpec)) {
      setNotice(
        "Upload an OpenAPI document and successfully parse it before continuing."
      );
      return;
    }

    if (step === 1 && !parsedSpec) {
      setNotice("Return to Step 1 and parse the OpenAPI document first.");
      return;
    }

    if (step === 1 && (!resourcesLoaded || resourceLoadError)) {
      showRequiredError("api-details-editor", resourceLoadError ? `Cannot verify existing resources: ${resourceLoadError}` : "Wait until existing resources finish loading.");
      return;
    }

    if (step === 1 && (!/^[a-z0-9][a-z0-9-]*$/.test(api.trim()) || !display.trim() || !basePath.trim() || !version.trim() || !description.trim() || !env)) {
      setIsEditingDetails(true);
      setDetailsValidationAttempted(true);
      setNotice("");
      requestAnimationFrame(() => document.getElementById("api-details-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }

    if (step === 1 && existingProxies.some((name) => name.trim().toLowerCase() === api.trim().toLowerCase())) {
      setIsEditingDetails(true);
      setDetailsValidationAttempted(true);
      setNotice("");
      requestAnimationFrame(() => document.getElementById("api-details-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    if (step === 1 && duplicatePath) {
      setIsEditingDetails(true);
      setDetailsValidationAttempted(true);
      setNotice("");
      requestAnimationFrame(() => document.getElementById("api-details-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }

    if (step === 2 && !securityApproach) {
      showRequiredError("security-editor", "Choose Framework or Policies before continuing.");
      return;
    }

    if (step === 2 && securityApproach === "framework") {
      const error = frameworkValidationError();
      if (error) { setFrameworkEditorEnabled(true); showRequiredError("security-editor", error); return; }
    }

    if (step === 3) {
      if (productMode === "new" && (!productName.trim() || !productDisplayName.trim() || !productEnvironment || !productAccess || !productApproval || !productProxy || !productResourcePath.trim())) {
        setIsEditingProduct(true);
        showRequiredError("product-editor", "Complete all required API Product fields before continuing.");
        return;
      }
      if (productMode === "new" && hasName(existingProducts, productName)) {
        setIsEditingProduct(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (productMode === "existing" && !existingProduct) {
        setIsEditingProduct(true);
        setProductValidationAttempted(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (productMode === "existing" && !productResourcePath.trim().startsWith("/")) {
        setIsEditingProduct(true);
        setProductValidationAttempted(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (appMode === "new" && developerMode === "new" && (!developerFirstName.trim() || !developerLastName.trim() || !developerEmail.trim() || !developerName.trim())) {
        setIsEditingDeveloper(true);
        setDeveloperValidationAttempted(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("developer-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (appMode === "new" && developerMode === "new" && hasName(existingDevelopers, developerEmail)) {
        setIsEditingDeveloper(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("developer-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (appMode === "new" && developerMode === "existing" && !existingDeveloper) {
        setIsEditingDeveloper(true);
        showRequiredError("developer-editor", "Select an existing Developer before continuing.");
        return;
      }
      if (appMode === "new" && !appName.trim()) {
        setIsEditingApp(true);
        setAppValidationAttempted(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("app-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (appMode === "new" && developerMode === "existing" && (developerAppsLoading || developerAppsError)) {
        setIsEditingApp(true);
        showRequiredError("app-editor", developerAppsError || "Wait until the developer's apps finish loading.");
        return;
      }
      if (appMode === "new" && developerMode === "existing" && hasName(developerApps, appName)) {
        setIsEditingApp(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("app-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (appMode === "existing" && !existingApp) {
        setIsEditingApp(true);
        showRequiredError("app-editor", "Select an existing Developer App before continuing.");
        return;
      }
      if (appMode === "existing" && (developerMode !== "existing" || appsWithOwnersLoading || appsWithOwnersError || !appsWithOwners.some((app) => app.name === existingApp && app.email === existingDeveloper))) {
        setIsEditingApp(true);
        showRequiredError("app-editor", "Select an app belonging to the selected existing developer.");
        return;
      }
    }

    if (step === 4) {
      if (targetMode === "existing" && !target) {
        setIsEditingTarget(true);
        showRequiredError("target-editor", "Select an existing Target Server before continuing.");
        return;
      }
      if (targetMode === "new" && (!newTarget.trim() || !backend.trim() || !targetPort.trim() || !targetProtocol)) {
        setIsEditingTarget(true);
        showRequiredError("target-editor", "Complete all required Target Server fields before continuing.");
        return;
      }
      if (targetMode === "new" && hasName(targets, newTarget)) {
        setIsEditingTarget(true);
        setNotice("");
        requestAnimationFrame(() => document.getElementById("target-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
    }

    const activeEditor =
      step === 1
        ? isEditingDetails
          ? "api-details-editor"
          : isEditingOperations
            ? "operations-editor"
            : null
        : step === 3
          ? isEditingProduct
            ? "product-editor"
            : isEditingDeveloper
              ? "developer-editor"
              : isEditingApp
                ? "app-editor"
                : null
          : step === 4 && isEditingTarget
            ? "target-editor"
            : step === 2 && securityApproach === "framework" && frameworkEditorEnabled
              ? "security-editor"
            : step === 2 && securityApproach === "framework" && isEditingPolicies
              ? "policies-editor"
            : step === 2 && securityApproach === "policies" && isEditingPolicies
              ? "policies-editor"
            : null;

    if (activeEditor) {
      showRequiredError(activeEditor, unsavedChangesMessage);
      return;
    }

    setNotice("");
    setStep(Math.min(5, step + 1));
  };

  const save = async () => {
    setSubmitting(true);
    try {
      const saved = draftId
        ? await apiClient.updateRequest(draftId, buildRequestInput(false))
        : await apiClient.createRequest(buildRequestInput(false));
      setDraftId(saved.id);
      setNotice(`Draft ${saved.id} saved.`, false);
      setPage("requests");
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Unable to save the draft."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async () => {
    setSubmitError("");
    if (securityApproach === "framework" && frameworkValidationError()) {
      setStep(2); setFrameworkEditorEnabled(true); setSectionError({ id: "security-editor", message: frameworkValidationError() });
      requestAnimationFrame(() => document.getElementById("security-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    if (securityApproach !== "framework" && (securityApproach !== "policies" || policyAuthMethods.length !== 1 || policyAuthMethods[0] !== "API Key")) {
      setSubmitError("Select only API Key to submit; multiple and other authentication methods are not supported yet.");
      return;
    }
    if (!/^[a-z0-9][a-z0-9-]*$/.test(api.trim())) {
      setStep(1);
      setIsEditingDetails(true);
      setDetailsValidationAttempted(true);
      setNotice("Correct the proxy name before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      const created = draftId
        ? await apiClient.updateRequest(draftId, buildRequestInput(false)).then(() => apiClient.submitRequest(draftId))
        : await apiClient.createRequest(buildRequestInput(true));
      setDraftId(null);
      setRequestId(created.id);
      setNotice("");
      setPage("provisioning");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to submit the request.");
    } finally {
      setSubmitting(false);
    }
  };

  function frameworkValidationError(): string {
    if (!frameworkOperations.length || frameworkConfiguredRules.length !== frameworkOperations.length) return "Select authentication for every API operation.";
    if (frameworkConfiguredRules.some(({ method, path }) => frameworkRules[ruleKey(method, path)] !== "API Key")) return "The authentication shared flow must be updated and verified before Basic Authentication, OAuth, or JWT can be provisioned. Only API Key is supported currently.";
    if (frameworkOperations.some(({ path }) => /[{}*]/.test(path))) return "The current authentication shared flow cannot safely match parameterized paths. Update and verify the shared flow before provisioning this API.";
    const positive = (value: string) => /^[1-9]\d*$/.test(value.trim()) && Number.isSafeInteger(Number(value));
    if (frameworkTrafficEnabled && (!positive(frameworkQuota) || !positive(frameworkQuotaInterval) || !positive(frameworkSpike))) return "Enter positive whole numbers for quota limit, interval, and spike arrest rate.";
    if (frameworkCors && (!frameworkCorsOrigins.trim() || !frameworkCorsMethods.trim() || !frameworkCorsHeaders.trim())) return "Enter allowed CORS origins, methods, and headers.";
    if (frameworkCors && frameworkCorsCredentials && frameworkCorsOrigins.split(",").some((origin) => origin.trim() === "*")) return "CORS credentials cannot be used with a wildcard origin.";
    return "";
  }

  const nav = (label: string, destination: Page, icon: SidebarIconName) => (
    <button
      className={`nav ${page === destination && (destination !== "resources" || !resourceView) ? "active" : ""}`}
      title={label}
      onClick={() => {
        if (destination === "resources") setResourceView(null);
        setPage(destination);
        closeSidebarOnSmallScreen();
      }}
    >
      <SidebarIcon name={icon} />
      <span className="nav-label">{label}</span>
    </button>
  );

  const apiCatalog = existingProducts.map((name) => ({
    name,
    environment: env,
    owner: "Not available",
    revision: "Not available",
  }));

  function renderCatalog() {
    const visibleApis = apiCatalog.filter((item) =>
      item.name.toLowerCase().includes(catalogQuery.toLowerCase())
    );

    return <>
      {title("API catalog", "Browse API products available in your Apigee organization.")}
      <section className="catalog-toolbar">
        <label className="catalog-search">
          <span>Search APIs</span>
          <input value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} placeholder="Search API products" />
        </label>
        <button className="secondary" onClick={() => setCatalogQuery("")}>Clear filters</button>
        <button className="primary" onClick={goCreate}>+ Create API</button>
      </section>
      <div className="api-catalog-grid">
        {visibleApis.map((item) => <article className="api-card" key={item.name}>
          <div className="api-card-top"><span className="api-mark">PRODUCT</span><em className="badge green">Available</em></div>
          <h2>{item.name}</h2><code>{item.name}</code><p>API product returned by the connected Apigee organization.</p>
          <dl><dt>Owner</dt><dd>{item.owner}</dd><dt>Deployment</dt><dd>{item.environment} · {item.revision}</dd></dl>
          <div className="api-card-actions"><button className="secondary" onClick={() => setPage("resources")}>View details</button><button className="text-button" onClick={() => setPage("publish")}>Deploy</button></div>
        </article>)}
      </div>
      {visibleApis.length === 0 && <section className="empty-state"><strong>No APIs found</strong><span>Try another search term or create a new API.</span></section>}
    </>;
  }

  function renderOpenApiSummary() {
    const methods = Array.from(
      new Set(parsedSpec?.resources.flatMap((resource) => resource.operations.map((operation) => operation.method)) ?? [])
    );

    return panel(
      <div className="openapi-summary-card">
        <h3>OpenAPI Summary <small>(From YAML)</small></h3>
        <div className="summary-line"><span>OpenAPI Version</span><b>{parsedSpec?.specVersion || "Not detected"}</b></div>
        <div className="summary-line"><span>API Title</span><b>{parsedSpec?.title || display}</b></div>
        <div className="summary-line"><span>Total Endpoints</span><b>{parsedSpec?.resources.length ?? 0}</b></div>
        <div className="summary-line methods-line"><span>HTTP Methods</span><div>{methods.length ? methods.map((method) => <em key={method} className={`method-chip method-${method.toLowerCase()}`}>{method}</em>) : <b>None</b>}</div></div>
        <div className="summary-line"><span>Schemas / Models</span><b>{parsedSpec?.schemaCount ?? 0}</b></div>
      </div>,
      "aside"
    );
  }

  function renderAuthenticationConfiguration(method: AuthType) {
    if (method === "API Key") {
      return <div className="compact-policy-fields"><label>API Key Header Name<input value={apiKeyHeader} onChange={(event) => setApiKeyHeader(event.target.value)} /></label></div>;
    }

    if (method === "Basic Authentication") {
      return <div className="compact-policy-identity"><label>Credential Verification Endpoint<input value={basicAuthService} onChange={(event) => setBasicAuthService(event.target.value)} /></label><label>Secret Reference<input value={basicAuthSecretReference} onChange={(event) => setBasicAuthSecretReference(event.target.value)} /></label></div>;
    }

    if (method === "OAuth 2.0") {
      return <div className="compact-policy-fields"><label>OAuth Grant Type<select value={oauthGrant} onChange={(event) => setOauthGrant(event.target.value)}><option>Client Credentials</option><option>Authorization Code</option></select></label><label>Allowed OAuth Scopes<input value={oauthScopes} onChange={(event) => setOauthScopes(event.target.value)} placeholder="Allowed OAuth scopes" /></label><label>Token Endpoint Path<input value={oauthTokenPath} onChange={(event) => setOauthTokenPath(event.target.value)} /></label></div>;
    }

    return <div className="compact-policy-identity"><label>JWT Issuer<input value={jwtIssuer} onChange={(event) => setJwtIssuer(event.target.value)} /></label><label>JWT Audience<input value={jwtAudience} onChange={(event) => setJwtAudience(event.target.value)} /></label><label>Signing Algorithm<select value={jwtAlgorithm} onChange={(event) => setJwtAlgorithm(event.target.value)}>{["RS256", "RS384", "RS512", "ES256"].map((algorithm) => <option key={algorithm}>{algorithm}</option>)}</select></label><label>JWKS URL<input value={jwksUrl} onChange={(event) => setJwksUrl(event.target.value)} /></label></div>;
  }

  function renderAuthPolicyIdentity(method: AuthType) {
    return <div className="compact-policy-identity">
      <label>Policy name<input value={authPolicyNames[method].policyName} onChange={(event) => setAuthPolicyNames((current) => ({ ...current, [method]: { ...current[method], policyName: event.target.value } }))} placeholder="Enter policy name" /></label>
      <label>Display name<input value={authPolicyNames[method].displayName} onChange={(event) => setAuthPolicyNames((current) => ({ ...current, [method]: { ...current[method], displayName: event.target.value } }))} placeholder="Enter display name" /></label>
    </div>;
  }

  function renderConsumerStep() {
    return (
      <div className="columns consumer-layout">
        <div className="panel consumer-config-sections">
        <div><h2>Step 4: API Product & Developer App</h2><p>Choose or create the resources associated with this API.</p></div>

        {panel(
          <>
            <div id="product-editor">
            {sectionError?.id === "product-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
            <div className="section-title-row">
              <h3>API Product</h3>
              <button className="edit-button" type="button" onClick={() => {
                  if (isEditingProduct) {
                    if (productMode === "existing" && (!existingProduct || !productResourcePath.trim().startsWith("/"))) {
                      setProductValidationAttempted(true);
                      setNotice("");
                      setSectionError(null);
                      return;
                    }
                    if (productMode === "new" && (!productName.trim() || !productDisplayName.trim() || !productEnvironment || !productAccess || !productApproval || !productProxy || !productResourcePath.trim())) {
                      setProductValidationAttempted(true);
                      return;
                    }
                    if (productMode === "new" && existingProducts.some((name) => name.trim().toLowerCase() === productName.trim().toLowerCase())) {
                      setNotice("");
                      setSectionError(null);
                      return;
                    }
                    setIsEditingProduct(false);
                    setSectionError(null);
                    setProductValidationAttempted(false);
                    setNotice("");
                  } else {
                    setIsEditingProduct(true);
                  }
                }}>
                  {isEditingProduct ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}
                </button>
            </div>
            </div>
            <p>
              API Products define which API resources and access
              conditions a consumer application can use.
            </p>

            {choose(productMode, (mode) => {
              setProductMode(mode);
              setProductValidationAttempted(false);
              setIsEditingProduct(false);
            })}

            {productMode === "new" ? (
              <div className="form">
                {isEditingProduct && notice === unsavedChangesMessage && <p className="edit-required-message">Save your API Product changes before continuing.</p>}
                {isEditingProduct && productValidationAttempted && <p className="edit-required-message">Please complete all required API Product fields.</p>}
                {notice.includes("API Product") && notice !== unsavedChangesMessage && <p className="edit-required-message">{notice}</p>}
                <div className="product-settings-box">
                  {field("Product Name *", productName, setProductName, "Product name", "text", !isEditingProduct, hasName(existingProducts, productName) ? "An API product with this name already exists." : null)}
                  {field(
                    "Display Name *",
                    productDisplayName,
                    setProductDisplayName,
                    "Display name",
                    "text",
                    !isEditingProduct
                  )}
                  {field(
                    "Description",
                    productDescription,
                    setProductDescription,
                    "Description",
                    "text",
                    !isEditingProduct
                  )}
                </div>
                <div className="product-form-divider" aria-hidden="true" />
                <div className="product-settings-box">
                  {field("Space", productSpace, setProductSpace, "Space", "text", !isEditingProduct)}
                  {select(
                    "Environment *",
                    productEnvironment,
                    setProductEnvironment,
                    environments,
                    !isEditingProduct
                  )}
                  {select(
                    "Access *",
                    productAccess,
                    setProductAccess,
                    ["Private", "Public", "Internal only"],
                    !isEditingProduct
                  )}
                  {select(
                    "Request approval",
                    productApproval,
                    setProductApproval,
                    ["Automatic", "Manual"],
                    !isEditingProduct
                  )}
                  {field("Allowed OAuth scopes", productOauthScopes, setProductOauthScopes, "Allowed OAuth scope", "text", !isEditingProduct)}
                  <div className="product-form-divider" aria-hidden="true" />
                  <div className="quota-fields">
                    <input
                      value={productQuotaLimit}
                      onChange={(event) => setProductQuotaLimit(event.target.value)}
                      placeholder="API quota limit"
                      disabled={!isEditingProduct}
                      aria-label="API quota limit"
                    />
                    <span>Request every</span>
                    <input
                      value={productQuotaInterval}
                      onChange={(event) => setProductQuotaInterval(event.target.value)}
                      placeholder="Time interval"
                      disabled={!isEditingProduct}
                      aria-label="Time interval"
                    />
                    <select
                      value={productQuotaUnit}
                      onChange={(event) => setProductQuotaUnit(event.target.value)}
                      disabled={!isEditingProduct}
                      aria-label="Quota unit"
                    >
                      <option value="" disabled>Unit</option>
                      {["second", "minute", "hour", "day", "month", "year"].map((unit) => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="product-form-divider" aria-hidden="true" />
                <div className="product-settings-box proxy-settings-box">
                  <select
                    value={productProxy}
                    onChange={(event) => setProductProxy(event.target.value)}
                    disabled={!isEditingProduct}
                    aria-label="API Proxy"
                  >
                    <option value="" disabled>API Proxy *</option>
                    {proxyOptions.map((proxy) => <option key={proxy} value={proxy}>{proxy}</option>)}
                  </select>
                  <h4 className="proxy-operation-title">Operation</h4>
                  <input
                    value={productResourcePath}
                    onChange={(event) => setProductResourcePath(event.target.value)}
                    placeholder="Path *"
                    disabled={!isEditingProduct}
                    aria-label="Path"
                  />
                  <label className="field method-picker" ref={methodsDropdownRef}>
                    <button
                      type="button"
                      className="method-picker-trigger"
                      onClick={() => setMethodsDropdownOpen((open) => !open)}
                      disabled={!isEditingProduct}
                      aria-expanded={methodsDropdownOpen}
                    >
                      <span className={selectedProductMethods.length ? "method-picker-value" : "method-picker-placeholder"}>
                        {selectedProductMethods.length ? selectedProductMethods.join(", ") : "Methods"}
                      </span>
                      <span aria-hidden="true"><ChevronDown size={16} /></span>
                    </button>
                    {methodsDropdownOpen && (
                      <div className="method-picker-menu">
                        {methodOptions.map((method) => (
                          <label key={method} className="method-picker-option">
                            <input
                              type="checkbox"
                              checked={selectedProductMethods.includes(method)}
                              onChange={() => toggleProductMethod(method)}
                            />
                            {method}
                          </label>
                        ))}
                      </div>
                    )}
                    <small className="method-picker-help">The HTTP methods allowed on the resource path. When none is specified, all methods are allowed.</small>
                  </label>
                </div>
              </div>
            ) : (
              <div className="form">
                {select(
                  "Existing API Product *",
                  existingProduct,
                  setExistingProduct,
                  existingProducts,
                  !isEditingProduct,
                  productValidationAttempted && !existingProduct ? "Select an existing API product." : null
                )}
                <div className="product-settings-box proxy-settings-box">
                  {field("API Proxy *", api, () => {}, "Proxy name", "text", true)}
                  {field("Path *", productResourcePath, setProductResourcePath, "Path", "text", !isEditingProduct, productValidationAttempted && !productResourcePath.trim().startsWith("/") ? "Enter a path beginning with /." : null)}
                  <label className="field method-picker" ref={methodsDropdownRef}>
                    <span>Methods</span>
                    <button type="button" className="method-picker-trigger" disabled={!isEditingProduct} aria-expanded={methodsDropdownOpen} onClick={() => setMethodsDropdownOpen((open) => !open)}>
                      <span className={selectedProductMethods.length ? "method-picker-value" : "method-picker-placeholder"}>{selectedProductMethods.length ? selectedProductMethods.join(", ") : "Select methods"}</span><ChevronDown size={16} aria-hidden="true" />
                    </button>
                    {methodsDropdownOpen && <div className="method-picker-menu">{methodOptions.map((method) => <label key={method} className="method-picker-option"><input type="checkbox" checked={selectedProductMethods.includes(method)} onChange={() => toggleProductMethod(method)} />{method}</label>)}</div>}
                    <small className="method-picker-help">If no methods are selected, all methods are allowed.</small>
                  </label>
                </div>
              </div>
            )}

            <div className="callout">
              The selected API Product will be associated with
              the API proxy being created.
            </div>
          </>
        )}


        {panel(
          <>
            <div id="app-editor">
            {sectionError?.id === "app-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
            <div className="section-title-row">
              <h3>Developer App</h3>
              <button className="edit-button" type="button" onClick={() => {
                  if (isEditingApp) {
                    if (appMode === "new" && !appName.trim()) {
                      setAppValidationAttempted(true);
                      return;
                    }
                    if (appMode === "new" && developerMode === "existing" && developerApps.some((name) => name.trim().toLowerCase() === appName.trim().toLowerCase())) {
                      setNotice("");
                      setSectionError(null);
                      return;
                    }
                    setIsEditingApp(false);
                    setSectionError(null);
                    setAppValidationAttempted(false);
                    setNotice("");
                  } else {
                    setIsEditingApp(true);
                  }
                }}>
                  {isEditingApp ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}
                </button>
            </div>
            </div>
            <p>
              A Developer App represents the application that
              consumes the API and holds its credentials.
            </p>

            {choose(appMode, (mode) => {
              setAppMode(mode);
              setExistingApp("");
              setIsEditingApp(false);
            })}

            {appMode === "new" ? (
              <div className="form">
                {isEditingApp && notice === unsavedChangesMessage && <p className="edit-required-message">Save your Developer App changes before continuing.</p>}
                {notice.includes("Developer App") && notice !== unsavedChangesMessage && <p className="edit-required-message">{notice}</p>}
                {field("App Name *", appName, setAppName, "App name", "text", !isEditingApp, appValidationAttempted && !appName.trim() ? "Enter app name" : developerMode === "existing" && hasName(developerApps, appName) ? "This developer already has an app with this name." : null)}
                {field("Display Name", appDisplayName, setAppDisplayName, "Display name", "text", !isEditingApp)}
                {developerMode === "existing" && developerAppsLoading && <p className="field-help">Checking the selected developer's apps…</p>}
                {developerMode === "existing" && developerAppsError && <p className="edit-required-message" role="alert">{developerAppsError}</p>}
              </div>
            ) : (
              <div className="form">
                <label className="field"><span>Existing Developer App</span>
                  <select value={existingApp && existingDeveloper ? JSON.stringify([existingApp, existingDeveloper]) : ""} disabled={!isEditingApp || appsWithOwnersLoading || Boolean(appsWithOwnersError)} onChange={(event) => {
                    if (!event.target.value) return;
                    const [name, email] = JSON.parse(event.target.value) as [string, string];
                    setExistingApp(name); setExistingDeveloper(email); setDeveloperMode("existing"); setIsEditingDeveloper(false);
                  }}>
                    <option value="" disabled>Select app and owner</option>
                    {appsWithOwners.map((app) => <option key={JSON.stringify([app.name, app.email])} value={JSON.stringify([app.name, app.email])}>{app.name} — {app.email}</option>)}
                  </select>
                </label>
                {appsWithOwnersLoading ? <p className="field-help">Loading apps and owners…</p> : appsWithOwnersError ? <p className="edit-required-message" role="alert">{appsWithOwnersError}</p> : !appsWithOwners.length ? <p className="field-help">No developer apps found.</p> : null}
              </div>
            )}

        {appMode === "new" && panel(
          <>
            <div id="developer-editor">
            {sectionError?.id === "developer-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
            <div className="section-title-row">
              <h3>Developer</h3>
              <button className="edit-button" type="button" onClick={() => {
                  if (isEditingDeveloper) {
                    if (
                      developerMode === "new" &&
                      (!developerFirstName.trim() || !developerLastName.trim() || !developerEmail.trim() || !developerName.trim())
                    ) {
                      setDeveloperValidationAttempted(true);
                      return;
                    }
                    if (developerMode === "new" && existingDevelopers.some((email) => email.trim().toLowerCase() === developerEmail.trim().toLowerCase())) {
                      setNotice("");
                      setSectionError(null);
                      return;
                    }
                    setIsEditingDeveloper(false);
                    setSectionError(null);
                    setDeveloperValidationAttempted(false);
                    setNotice("");
                  } else {
                    setIsEditingDeveloper(true);
                  }
                }}>
                  {isEditingDeveloper ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}
                </button>
            </div>
            </div>
            <p>
              A Developer represents the consumer or partner
              registered in Apigee.
            </p>

            {choose(developerMode, (mode) => {
              setDeveloperMode(mode);
              setExistingApp("");
              setIsEditingDeveloper(false);
              setDeveloperValidationAttempted(false);
            })}

            {developerMode === "new" ? (
              <div className="form">
                {isEditingDeveloper && notice === unsavedChangesMessage && <p className="edit-required-message">Save your Developer changes before continuing.</p>}
                {(notice === "Complete all required Developer fields before continuing." || notice === "Select an existing Developer before continuing." || notice.startsWith("A Developer with email")) && <p className="edit-required-message">{notice}</p>}
                {developerField(
                  "First Name *",
                  developerFirstName,
                  setDeveloperFirstName,
                  "First name *",
                  "text",
                  developerValidationAttempted && !developerFirstName.trim() ? "Enter developer's first name" : null
                )}
                {developerField(
                  "Last Name *",
                  developerLastName,
                  setDeveloperLastName,
                  "Last name *",
                  "text",
                  developerValidationAttempted && !developerLastName.trim() ? "Enter developer's last name" : null
                )}
                {developerField(
                  "Email *",
                  developerEmail,
                  setDeveloperEmail,
                  "Email *",
                  "email",
                  developerValidationAttempted && !developerEmail.trim() ? "Enter developer's email" : hasName(existingDevelopers, developerEmail) ? "A developer with this email already exists." : null
                )}
                {developerField(
                  "Username *",
                  developerName,
                  setDeveloperName,
                  "Username *",
                  "text",
                  developerValidationAttempted && !developerName.trim() ? "Enter developer's username" : null
                )}
              </div>
            ) : (
              <div className="form">
                {select(
                  "Existing Developer",
                  existingDeveloper,
                  (value) => { setExistingDeveloper(value); setExistingApp(""); },
                  existingDevelopers,
                  !isEditingDeveloper
                )}
              </div>
            )}
          </>
        )}

            <div className="callout">
              Selecting an existing app also selects its owner as the Developer.
              The backend will validate existing product
              associations before making changes.
            </div>
          </>
        )}
        </div>

        {panel(
          <>
            <h3>Access Configuration Summary</h3>

            <dl>
              <dt>Consumer</dt>
              <dd>{consumer}</dd>

              <dt>Authentication</dt>
              <dd>{auth}</dd>

              <dt>API Product</dt>
              <dd>
                {productMode === "new"
                  ? productName
                  : existingProduct}
              </dd>

              <dt>Developer</dt>
              <dd>
                {developerMode === "new"
                  ? developerEmail
                  : existingDeveloper}
              </dd>

              <dt>Developer App</dt>
              <dd>
                {appMode === "new" ? appName : existingApp}
              </dd>
            </dl>

            <h3>Security Implementation</h3>

            <div className="callout">
              <strong>Selected mechanism</strong>
              {securityApproach === "framework" ? "Framework configuration pending" : policyAuthMethods.join(", ") || "None selected"}
            </div>

            <div className="callout">
              This configuration will be saved as part of the
              API request. Actual Apigee resource creation and
              policy generation will happen through the backend.
            </div>
          </>,
          "aside"
        )}
      </div>
    );
  }

  function renderWizard() {
    return (
      <>
        {title(
          "Create API",
          "Onboard a new API by uploading an OpenAPI YAML file and configuring Apigee resources."
        )}

        <div className="steps">
          {steps.map((stepName, index) => (
            <button
              key={stepName}
              className={
                index === step
                  ? "current"
                  : index < step
                    ? "done"
                    : ""
              }
              onClick={() => {
                if (index < step) {
                  setStep(index);
                  setNotice("");
                }
              }}
            >
              <b>{index < step ? <Check size={16} strokeWidth={2.4} aria-hidden="true" /> : index + 1}</b>
              <span>{stepName}</span>
            </button>
          ))}
        </div>

        {notice && <div className={`notice ${noticeIsError ? "notice-error" : ""}`} role={noticeIsError ? "alert" : "status"}>{notice}</div>}

        {/* STEP 1: YAML */}
        {step === 0 && (
          <div className="columns">
            {panel(
              <>
                <h2>Step 1: Upload & Validate YAML</h2>
                <p>
                  Upload your OpenAPI specification. Mandatory
                  validation errors must be resolved before
                  proceeding.
                </p>

                <label className="drop">
                  <input
                    type="file"
                    accept=".yaml,.yml,.json"
                    onChange={(event) => {
                      const file = event.target.files?.[0];

                      if (file) {
                        setFileName(file.name);

                        const reader = new FileReader();

                        reader.onload = () => {
                          setYaml(String(reader.result || ""));
                          setValid(false);
                        setParsedSpec(null);
                        setValidationErrors([]);
                          setParsedSpec(null);
                          setValidationErrors([]);
                        };

                        reader.readAsText(file);
                      }
                    }}
                  />

                  <strong><Upload size={24} aria-hidden="true" /></strong>
                  <b>Upload OpenAPI YAML file</b>
                  <span>
                    or <em>Choose File</em>
                  </span>
                  <small>
                    Supported .yaml, .yml, .json
                  </small>
                </label>

                {fileName && (
                  <div className="file">
                    {fileName}
                    <button
                      onClick={() => {
                        setFileName("");
                        setYaml("");
                        setValid(false);
                        setParsedSpec(null);
                        setValidationErrors([]);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}

                <label className="field">
                  <span>Or paste OpenAPI YAML</span>
                  <textarea
                    rows={7}
                    value={yaml}
                    onChange={(event) => {
                      setYaml(event.target.value);
                      setValid(false);
                      setParsedSpec(null);
                      setValidationErrors([]);
                    }}
                    placeholder={`openapi: 3.0.3
info:
  title: Shipment API
paths: {}`}
                  />
                </label>

                <button
                  className="primary"
                  disabled={validating || !yaml.trim()}
                  onClick={async () => {
                    setValidating(true);
                    try {
                      const result = await apiClient.validateSpec(yaml);
                      setParsedSpec(result);
                      setValidationErrors([]);
                      setValid(true);

                      // Populate editable API details from the uploaded specification.
                      setDisplay(result.title);
                      const apiSlug = result.title
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, "");
                      setApi(apiSlug.endsWith("-api") ? apiSlug : `${apiSlug}-api`);
                      setVersion(result.version || "v1");
                      setDescription(result.description || "");
                      if (result.basePath) {
                        setBasePath(result.basePath);
                      }

                      setNotice(
                        `OpenAPI specification validated by the backend. Found ${result.resources.length} resources and ${result.totalOperations} operations.`, false
                      );
                    } catch (error) {
                      setValid(false);
                      setParsedSpec(null);
                      const message =
                        error instanceof Error
                          ? error.message
                          : "Unable to validate the OpenAPI document.";
                      setValidationErrors([message]);
                      setNotice("");
                    } finally {
                      setValidating(false);
                    }
                  }}
                >
                  {validating ? "Validating…" : "Validate & Lint YAML"}
                </button>

                {validationErrors.length > 0 && (
                  <div className="openapi-errors" role="alert">
                    <strong>Unable to parse OpenAPI specification</strong>
                    {validationErrors.map((error, index) => (
                      <p key={`${index}-${error}`}>{error}</p>
                    ))}
                  </div>
                )}

                {valid && parsedSpec && (
                  <div className="openapi-success">
                    <strong><CircleCheck size={16} aria-hidden="true" /> OpenAPI document parsed</strong>
                    <span>
                      {parsedSpec.resources.length} resources ·{" "}
                      {parsedSpec.totalOperations} operations ·{" "}
                      {parsedSpec.schemaCount} schemas
                    </span>
                  </div>
                )}
              </>
            )}

            {panel(
              <div className="validation-check-card">
                <h3>Validation checks</h3>
                <ul className={valid ? "validation-list is-valid" : "validation-list"}>
                  {["OpenAPI version", "API title and description", "Paths and operations", "Request and response schemas", "Organization naming rules"].map((check) => (
                    <li key={check}><i>{valid ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}</i>{check}</li>
                  ))}
                </ul>
                <small>{valid ? "All checks passed" : "Upload and validate YAML to run these checks."}</small>
              </div>,
              "aside"
            )}
          </div>
        )}

        {/* STEP 2: API DETAILS AND GENERATED RESOURCES */}
        {step === 1 && (
          <div className="openapi-step-two">
            <div className="columns">
              {panel(
                <div id="api-details-editor">
                  {sectionError?.id === "api-details-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
                  <div className="section-title-row">
                    <h2>Step 2: API Details</h2>
                    <button className="edit-button" type="button" onClick={() => {
                      if (isEditingDetails) {
                        if (!resourcesLoaded || resourceLoadError) {
                          setDetailsValidationAttempted(true);
                          setNotice(resourceLoadError ? `Cannot verify existing resources: ${resourceLoadError}` : "Wait until existing resources finish loading.");
                          return;
                        }
                        if (!/^[a-z0-9][a-z0-9-]*$/.test(api.trim()) || !display.trim() || !basePath.trim() || !version.trim() || !description.trim() || !env) {
                          setDetailsValidationAttempted(true);
                          setNotice("");
                          setSectionError(null);
                          return;
                        }
                        if (existingProxies.some((name) => name.trim().toLowerCase() === api.trim().toLowerCase())) {
                          setDetailsValidationAttempted(true);
                          setNotice("");
                          setSectionError(null);
                          return;
                        }
                        if (duplicatePath) {
                          setDetailsValidationAttempted(true);
                          setNotice("");
                          setSectionError(null);
                          return;
                        }
                        setIsEditingDetails(false);
                        setSectionError(null);
                        setDetailsValidationAttempted(false);
                        setNotice("");
                      } else {
                        setIsEditingDetails(true);
                      }
                    }}>
                      {isEditingDetails ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}
                    </button>
                  </div>
                  <p>
                    Review the API metadata extracted from your OpenAPI
                    document. Select Edit details to make a change.
                  </p>

                  {isEditingDetails && notice === unsavedChangesMessage && (
                    <p className="edit-required-message">Save your API details before continuing.</p>
                  )}
                  {isEditingDetails && detailsValidationAttempted && !sectionError && notice && (
                    <p className="edit-required-message">{notice || "Complete all required API Details fields before saving."}</p>
                  )}

                  <div className="form">
                    {field("Proxy Name *", api, setApi, "", "text", !isEditingDetails, detailsValidationAttempted && !api.trim() ? "Enter proxy name" : detailsValidationAttempted && !/^[a-z0-9][a-z0-9-]*$/.test(api.trim()) ? "Use lowercase letters, numbers and hyphens; start with a letter or number." : hasName(existingProxies, api) ? "A proxy with this name already exists." : null)}
                    {field("Display Name *", display, setDisplay, "", "text", !isEditingDetails, detailsValidationAttempted && !display.trim() ? "Enter display name" : null)}
                    {field("Base Path *", basePath, setBasePath, "", "text", !isEditingDetails, detailsValidationAttempted && !basePath.trim() ? "Enter base path" : duplicatePath ? `This base path already exists in ${env}.` : null)}
                    {field("API Version *", version, setVersion, "", "text", !isEditingDetails, detailsValidationAttempted && !version.trim() ? "Enter API version" : null)}
                    {field("Description *", description, setDescription, "", "text", !isEditingDetails, detailsValidationAttempted && !description.trim() ? "Enter description" : null)}
                    {select(
                      "Environment *",
                      env,
                      setEnv,
                      environments,
                      !isEditingDetails,
                      detailsValidationAttempted && !env ? "Select environment" : null
                    )}
                    {field("Owning Team", owningTeam, setOwningTeam, "", "text", !isEditingDetails)}
                    {field("Contact Email", contactEmail, setContactEmail, "", "email", !isEditingDetails)}
                  </div>
                </div>
              )}

              {renderOpenApiSummary()}
            </div>

            <section className="panel generated-resources-panel" id="operations-editor">
              {sectionError?.id === "operations-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
              <div className="generated-resources-heading">
                <div>
                  <h2>Generated API Resources & Conditional Flows</h2>
                  <p>
                    These resources and operations were extracted from the
                    uploaded OpenAPI document. Review or edit the proposed
                    Apigee flow names and conditions before continuing.
                  </p>
                </div>
                <div className="generated-heading-actions">
                  <button className="edit-button" type="button" disabled={!parsedSpec} onClick={() => {
                    if (isEditingOperations) {
                      setIsEditingOperations(false);
                      setSectionError(null);
                      setNotice("");
                    } else {
                      setIsEditingOperations(true);
                    }
                  }}>
                    {isEditingOperations ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}
                  </button>
                  <span className="resource-count">
                  {parsedSpec?.resources.length ?? 0} resources ·{" "}
                  {parsedSpec?.totalOperations ?? 0} operations
                  </span>
                </div>
              </div>

              {isEditingOperations && notice === unsavedChangesMessage && (
                <p className="edit-required-message">Save your operation changes before continuing.</p>
              )}

              {!parsedSpec ? (
                <div className="info">
                  Upload and successfully parse an OpenAPI document in Step 1
                  to see generated resources and flows here.
                </div>
              ) : parsedSpec.resources.length === 0 ? (
                <div className="info">
                  No HTTP operations were found in the OpenAPI paths section.
                </div>
              ) : (
                <div className="generated-resource-list">
                  {parsedSpec.resources.map((resource, resourceIndex) => (
                    <article className="generated-resource-card" key={resource.path}>
                      <div className="generated-resource-title">
                        <div>
                          <span className="generated-resource-kicker">
                            RESOURCE {resourceIndex + 1}
                          </span>
                          <h3>{resource.path}</h3>
                          <small>
                            Apigee path pattern: {resource.apigeePath}
                          </small>
                        </div>
                        <span className="resource-count">
                          {resource.operations.length} operations
                        </span>
                      </div>

                      <div className="generated-operation-list">
                        {resource.operations.map((operation) => (
                          <div
                            className={`generated-operation ${operation.enabled ? "" : "operation-disabled"}`}
                            key={operation.id}
                          >
                            <div className="generated-operation-top">
                              <label className="generated-operation-enable">
                                <input
                                  type="checkbox"
                                  checked={operation.enabled}
                                  disabled={!isEditingOperations}
                                  onChange={(event) => {
                                    setParsedSpec((previous) =>
                                      previous
                                        ? {
                                            ...previous,
                                            resources: previous.resources.map((item) => ({
                                              ...item,
                                              operations: item.operations.map((op) =>
                                                op.id === operation.id
                                                  ? { ...op, enabled: event.target.checked }
                                                  : op
                                              ),
                                            })),
                                          }
                                        : previous
                                    );
                                  }}
                                />
                                <span className={`http-method method-${operation.method.toLowerCase()}`}>
                                  {operation.method}
                                </span>
                              </label>
                              <span className="generated-operation-summary">
                                {operation.summary || operation.operationId || "No summary provided"}
                              </span>
                            </div>

                            <div className="generated-flow-fields">
                              <label>
                                <span>Apigee Flow Name</span>
                                <input
                                  value={operation.flowName}
                                  disabled={!isEditingOperations}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    setParsedSpec((previous) =>
                                      previous
                                        ? {
                                            ...previous,
                                            resources: previous.resources.map((item) => ({
                                              ...item,
                                              operations: item.operations.map((op) =>
                                                op.id === operation.id
                                                  ? { ...op, flowName: value }
                                                  : op
                                              ),
                                            })),
                                          }
                                        : previous
                                    );
                                  }}
                                />
                              </label>
                              <label className="generated-condition-field">
                                <span>Conditional Flow Expression</span>
                                <input
                                  value={operation.condition}
                                  disabled={!isEditingOperations}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    setParsedSpec((previous) =>
                                      previous
                                        ? {
                                            ...previous,
                                            resources: previous.resources.map((item) => ({
                                              ...item,
                                              operations: item.operations.map((op) =>
                                                op.id === operation.id
                                                  ? { ...op, condition: value }
                                                  : op
                                              ),
                                            })),
                                          }
                                        : previous
                                    );
                                  }}
                                />
                              </label>
                            </div>

                            <div className="generated-operation-meta">
                              <span>Operation ID: {operation.operationId || "Not specified"}</span>
                              <span>Parameters: {operation.parameters.length}</span>
                              <span>Request body: {operation.hasRequestBody ? "Yes" : "No"}</span>
                              <span>Responses: {operation.responseCodes.join(", ") || "Not specified"}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <div className="callout">
                <strong>Generation note</strong>
                <span>
                  Flow conditions are proposed from the HTTP method and
                  OpenAPI path. The backend will validate and generate the
                  final Apigee proxy bundle. Disabled operations will be
                  excluded from the generated proxy configuration.
                </span>
              </div>
            </section>
          </div>
        )}

        {/* STEP 3: SECURITY APPROACH */}
        <div className="security-step-workspace" hidden={step !== 2}>
        {step === 2 && <div className={`security-step-layout ${securityApproach === "policies" ? "policies-selected" : ""}`}>{panel(
          <div id="security-editor">
            <div className="section-title-row">
              <h2>Step 3: Framework or Policies</h2>
              {securityApproach && <button type="button" className="edit-button" onClick={() => { if (securityApproach === "framework") setFrameworkEditorEnabled((editing) => !editing); else setPolicyEditorEnabled((editing) => !editing); setSectionError(null); }}>{(securityApproach === "framework" ? frameworkEditorEnabled : policyEditorEnabled) ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}</button>}
            </div>
            <p>Choose how to configure security and traffic management.</p>
            {sectionError?.id === "security-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
            <div className="choose security-approach-choices">
              <button type="button" aria-pressed={securityApproach === "framework"} className={securityApproach === "framework" ? "picked" : ""} onClick={() => { setSecurityApproach("framework"); setSectionError(null); }}>Framework</button>
              <button type="button" aria-pressed={securityApproach === "policies"} className={securityApproach === "policies" ? "picked" : ""} onClick={() => { setSecurityApproach("policies"); setSectionError(null); }}>Policies</button>
            </div>
            {securityApproach === "framework" && <div className="security-approach-content framework-approach-content">
              <fieldset className="policy-edit-fields" disabled={!frameworkEditorEnabled}>
              <div className="consumer-type-box authentication-rules-box">
                <h3>Authentication Rules</h3>
                <p>Choose an authentication method for each API operation.</p>
                {frameworkOperations.length > 0 ? <>
                  <div className="authentication-rules-bulk"><label className="field"><span>Apply to all operations</span><select value={frameworkBulkAuth} onChange={(event) => setFrameworkBulkAuth(event.target.value as "" | "none" | AuthType)}><option value="">Select authentication</option><option value="none">None</option>{(["API Key", "Basic Authentication", "OAuth 2.0", "JWT"] as AuthType[]).map((method) => <option key={method} value={method}>{method}</option>)}</select></label><button type="button" className="primary authentication-apply-button" disabled={!frameworkBulkAuth} onClick={() => { if (!frameworkBulkAuth) return; setFrameworkRules((current) => { const next = { ...current }; frameworkOperations.forEach(({ method, path }) => { if (frameworkBulkAuth === "none") delete next[ruleKey(method, path)]; else next[ruleKey(method, path)] = frameworkBulkAuth; }); return next; }); }}>Apply to all</button></div>
                  <div className="authentication-rules-list">{frameworkOperations.map(({ method, path }) => <div className="authentication-rule" key={ruleKey(method, path)}><span className="authentication-rule-method" data-method={method}>{method}</span><span className="authentication-rule-path">{path}</span><label className="authentication-rule-select"><span>Authentication</span><select aria-label={`Authentication for ${method} ${path}`} value={frameworkRules[ruleKey(method, path)] ?? ""} onChange={(event) => { const value = event.target.value as "" | AuthType; setFrameworkRules((current) => { const next = { ...current }; if (value) next[ruleKey(method, path)] = value; else delete next[ruleKey(method, path)]; return next; }); }}><option value="">Select authentication</option>{(["API Key", "Basic Authentication", "OAuth 2.0", "JWT"] as AuthType[]).map((option) => <option key={option} value={option}>{option}</option>)}</select></label></div>)}</div>
                </> : <p>No enabled API operations are available.</p>}
              </div>
              <div className={`compact-policy-row framework-option${frameworkTrafficEnabled ? " is-selected" : ""}`}>
              <div className="compact-policy-summary"><label className="compact-policy-check shared-flow-toggle"><input type="checkbox" role="switch" checked={frameworkTrafficEnabled} onChange={(event) => setFrameworkTrafficEnabled(event.target.checked)} /><span className="framework-toggle-track" aria-hidden="true" /><span><strong>Traffic Management</strong><small>Configure quota and spike arrest limits.</small></span></label></div>
              {frameworkTrafficEnabled && <div className="framework-option-fields traffic-settings">
                <h4>Quota</h4><div className="form">
                {field("Quota limit", frameworkQuota, setFrameworkQuota, "Quota limit", "number")}
                {field("Time interval", frameworkQuotaInterval, setFrameworkQuotaInterval, "Time interval", "number")}
                {select("Quota period", frameworkQuotaUnit, setFrameworkQuotaUnit, ["minute", "hour", "day", "week", "month"])}
                </div>
                <hr /><h4>Spike Arrest</h4><div className="form">
                {field("Spike arrest rate", frameworkSpike, setFrameworkSpike, "Spike arrest rate", "number")}
                {select("Spike arrest period", frameworkSpikeUnit, setFrameworkSpikeUnit, ["second", "minute"])}
                </div>
              </div>}
              </div>
              <div className={`compact-policy-row framework-option${frameworkCors ? " is-selected" : ""}`}>
              <div className="compact-policy-summary"><label className="compact-policy-check shared-flow-toggle"><input type="checkbox" role="switch" checked={frameworkCors} onChange={(event) => setFrameworkCors(event.target.checked)} /><span className="framework-toggle-track" aria-hidden="true" /><span><strong>CORS</strong><small>Enable cross-origin requests for this API.</small></span></label></div>
              {frameworkCors && <div className="form framework-option-fields">
                {field("Allowed origins", frameworkCorsOrigins, setFrameworkCorsOrigins, "Allowed origins")}
                {field("Allowed methods", frameworkCorsMethods, setFrameworkCorsMethods, "Allowed methods")}
                {field("Allowed headers", frameworkCorsHeaders, setFrameworkCorsHeaders, "Allowed headers")}
                <label><input type="checkbox" checked={frameworkCorsCredentials} onChange={(event) => setFrameworkCorsCredentials(event.target.checked)} /> Allow credentials</label>
              </div>}
              </div>
              </fieldset>
            </div>}
            {securityApproach === "policies" && <div className="security-approach-content">
              <h3 className="policy-category-heading">Security</h3>
              <fieldset className="policy-edit-fields" disabled={!policyEditorEnabled}>
                <div className="authentication-policy-list">
                  {([
                    { method: "API Key", description: "Verify an API key associated with a developer app." },
                    { method: "OAuth 2.0", description: "Validate OAuth access tokens and scopes." },
                    { method: "JWT", description: "Verify signed JSON Web Tokens and their claims." },
                    { method: "Basic Authentication", description: "Handle Basic credentials with a verification service." },
                  ] as { method: AuthType; description: string }[]).map(({ method, description }) => (
                    <div className={`compact-policy-row${policyAuthMethods.includes(method) ? " is-selected" : ""}`} key={method}>
                      <div className="compact-policy-summary">
                        <label className="compact-policy-check">
                          <input type="checkbox" aria-label={method} checked={policyAuthMethods.includes(method)} onChange={(event) => { const checked = event.target.checked; setPolicyAuthMethods((current) => checked ? [...current, method] : current.filter((item) => item !== method)); setExpandedAuthPolicies((current) => checked ? [...current.filter((item) => item !== method), method] : current.filter((item) => item !== method)); }} />
                          <span><strong>{method === "JWT" ? "Verify JWT" : method}</strong><small>{description}</small></span>
                        </label>
                        {policyAuthMethods.includes(method) && <button type="button" className="compact-policy-toggle" aria-label={`${expandedAuthPolicies.includes(method) ? "Collapse" : "Expand"} ${method} configuration`} aria-expanded={expandedAuthPolicies.includes(method)} onClick={() => setExpandedAuthPolicies((current) => current.includes(method) ? current.filter((item) => item !== method) : [...current, method])}><span className={`dropdown-caret policy-toggle-caret ${expandedAuthPolicies.includes(method) ? "is-open" : ""}`} aria-hidden="true" /></button>}
                      </div>
                      {policyAuthMethods.includes(method) && expandedAuthPolicies.includes(method) && <div className="compact-policy-config">{renderAuthPolicyIdentity(method)}{renderAuthenticationConfiguration(method)}</div>}
                    </div>
                  ))}
                </div>
              </fieldset>
            </div>}
            <div ref={setPolicyEditorContainer} />
          </div>
        )}
          <div className="security-sidebar">{panel(
            <div className="security-live-summary" aria-live="polite">
              <h3>Summary</h3>
              {!securityApproach ? <p>Choose Framework or Policies to see your selections.</p> : <dl>
                <dt>Approach</dt><dd>{securityApproach === "framework" ? "Framework" : "Policies"}</dd>
                <dt>Authentication</dt><dd>{securityApproach === "framework" ? `${frameworkConfiguredRules.length} of ${frameworkOperations.length} operations configured` : policyAuthMethods.join(", ") || "None selected"}</dd>
                {securityApproach === "framework" ? <>
                  <dt>Quota</dt><dd>{frameworkTrafficEnabled && frameworkQuota ? `${frameworkQuota} per ${frameworkQuotaUnit}` : "Not set"}</dd>
                  <dt>Spike arrest</dt><dd>{frameworkTrafficEnabled && frameworkSpike ? `${frameworkSpike} per ${frameworkSpikeUnit}` : "Not set"}</dd>
                  <dt>CORS</dt><dd>{frameworkCors ? "Selected" : "Not selected"}</dd>
                </> : <>
                  <dt>Quota</dt><dd>{policyConfig.quota?.enabled ? "Selected" : "Not selected"}</dd>
                  <dt>Spike arrest</dt><dd>{policyConfig.spikeArrest?.enabled ? "Selected" : "Not selected"}</dd>
                  <dt>CORS</dt><dd>{policyConfig.cors?.enabled ? "Selected" : "Not selected"}</dd>
                  <dt>JSON threat protection</dt><dd>{policyConfig.jsonThreatProtection?.enabled ? "Selected" : "Not selected"}</dd>
                </>}
                <dt>Shared flows</dt><dd>{policyConfig.sharedFlows?.length ?? 0} selected</dd>
              </dl>}
            </div>, "aside"
          )}<div className="security-preview-container" ref={setPreviewContainer} /></div>
        </div>}

        <div hidden={step !== 2 || !securityApproach}>
          <PolicyBuilder
            sharedFlowsByEnvironment={resources.sharedFlows}
            environment={env}
            editing={securityApproach === "policies" ? policyEditorEnabled : frameworkEditorEnabled}
            showPolicies={securityApproach === "policies"}
            previewContainer={previewContainer}
            editorContainer={policyEditorContainer}
            initialValues={policyConfig}
            onChange={setPolicyConfig}
            onEditingChange={(editing) => { setIsEditingPolicies(editing); }}
            needsSaveAttention={sectionError?.id === "policies-editor"}
          />
        </div>
        </div>

        {/* STEP 4: PRODUCT AND DEVELOPER APP */}
        {step === 3 && renderConsumerStep()}

        {/* STEP 5: TARGET */}
        {step === 4 && (
          <div className="columns">
            {panel(
              <>
                <div id="target-editor">
                {sectionError?.id === "target-editor" && <p className="edit-required-message" role="alert">{sectionError.message}</p>}
                <div className="section-title-row">
                  <h2>Step 5: Target & Backend Configuration</h2>
                  <button className="edit-button" type="button" onClick={() => {
                      if (isEditingTarget) {
                        if (targetMode === "new" && (!newTarget.trim() || !backend.trim() || !targetPort.trim() || !targetProtocol)) {
                          setTargetValidationAttempted(true);
                          return;
                        }
                        if (targetMode === "new" && targets.some((name) => name.trim().toLowerCase() === newTarget.trim().toLowerCase())) {
                          setNotice("");
                          setSectionError(null);
                          return;
                        }
                        setIsEditingTarget(false);
                        setSectionError(null);
                        setTargetValidationAttempted(false);
                        setNotice("");
                      } else {
                        setIsEditingTarget(true);
                      }
                    }}>
                      {isEditingTarget ? "Save" : <><Pencil size={15} aria-hidden="true" /> Edit</>}
                    </button>
                </div>
                </div>
                <p>
                  Choose an existing Target Server or create
                  a new one for the selected environment.
                </p>

                {choose(targetMode, (mode) => {
                  setTargetMode(mode);
                  setIsEditingTarget(false);
                })}

                {targetMode === "existing" ? (
                  <div className="form">
                    {select(
                      "Existing Target Server",
                      target,
                      setTarget,
                      targets,
                      !isEditingTarget
                    )}
                  </div>
                ) : (
                  <div className="form target-server-form">
                    {isEditingTarget && notice === unsavedChangesMessage && <p className="edit-required-message">Save your Target Server changes before continuing.</p>}
                    {isEditingTarget && targetValidationAttempted && <p className="edit-required-message">Complete all required Target Server fields.</p>}
                    {notice.includes("Target Server") && notice !== unsavedChangesMessage && <p className="edit-required-message">{notice}</p>}
                    {field(
                      "Target Server Name *",
                      newTarget,
                      setNewTarget,
                      "",
                      "text",
                      !isEditingTarget,
                      hasName(targets, newTarget) ? `A target server with this name already exists in ${env}.` : null
                    )}
                    {field(
                      "Host *",
                      backend,
                      (value) => setBackend(
                        value
                          .replace(/^https?:\/\//i, "")
                          .replace(/\/.*$/, "")
                      ),
                      "e.g. backend.internal.company.com",
                      "text",
                      !isEditingTarget
                    )}
                    <p className="field-help">Enter a hostname only—do not include <code>http://</code>, <code>https://</code>, or a path.</p>
                    {select(
                      "Protocol",
                      targetProtocol,
                      setTargetProtocol,
                      ["HTTPS", "HTTP"],
                      !isEditingTarget
                    )}
                    {field("Port *", targetPort, setTargetPort, "e.g. 443", "text", !isEditingTarget)}
                    <label className="target-ssl-toggle">
                      <input
                        type="checkbox"
                        checked={targetSsl}
                        onChange={(event) => setTargetSsl(event.target.checked)}
                        disabled={!isEditingTarget}
                      />
                      Enable SSL
                    </label>
                  </div>
                )}

                <div className="callout">
                  Target Servers are environment-level Apigee
                  resources. The backend will create or validate
                  the selected resource before deployment.
                </div>
              </>
            )}

            {panel(
              <>
                <h3>Target Summary</h3>
                <dl>
                  <dt>Selection</dt>
                  <dd>{targetMode}</dd>

                  <dt>Target Server</dt>
                  <dd>
                    {targetMode === "new" ? newTarget : target}
                  </dd>

                  <dt>Environment</dt>
                  <dd>{env}</dd>
                </dl>
              </>,
              "aside"
            )}
          </div>
        )}

        {/* STEP 6: REVIEW */}
        {step === 5 && (
          <div className="columns">
            {panel(
              <>
                <h2>Step 6: Review & Submit</h2>
                <p>
                  Review your configuration before submitting
                  the API onboarding request.
                </p>

                <h3>API Details</h3>
                <dl>
                  <dt>API Name</dt>
                  <dd>{api}</dd>

                  <dt>Display Name</dt>
                  <dd>{display}</dd>

                  <dt>Base Path</dt>
                  <dd>{basePath}</dd>

                  <dt>Version / Environment</dt>
                  <dd>{version} / {env}</dd>

                  <dt>Description</dt>
                  <dd>{description}</dd>
                </dl>

                <h3>Consumer & Authentication</h3>
                <dl>
                  <dt>Approach</dt>
                  <dd>{securityApproach === "framework" ? "Framework" : "Policies"}</dd>

                  {securityApproach === "framework" && <>
                  <dt>Quota</dt><dd>{frameworkTrafficEnabled && frameworkQuota ? `${frameworkQuota} per ${frameworkQuotaUnit}` : "Not set"}</dd>
                  <dt>Spike arrest</dt><dd>{frameworkTrafficEnabled && frameworkSpike ? `${frameworkSpike} per ${frameworkSpikeUnit}` : "Not set"}</dd>
                  <dt>CORS framework</dt><dd>{frameworkCors ? "Selected" : "Not selected"}</dd>
                  </>}

                  <dt>Authentication</dt>
                  <dd>{securityApproach === "framework" ? `${frameworkConfiguredRules.length} of ${frameworkOperations.length} operations configured` : policyAuthMethods.join(", ") || "None selected"}</dd>

                  <dt>API Product</dt>
                  <dd>
                    {productMode === "new"
                      ? `${productName} (new)`
                      : `${existingProduct} (existing)`}
                  </dd>

                  <dt>Developer</dt>
                  <dd>
                    {developerMode === "new"
                      ? developerEmail
                      : existingDeveloper}
                  </dd>

                  <dt>Developer App</dt>
                  <dd>
                    {appMode === "new" ? appName : existingApp}
                  </dd>
                </dl>

                {securityApproach === "policies" && <><h3>Authentication Configuration</h3>

                {policyAuthMethods.includes("API Key") && (
                  <dl>
                    <dt>Header</dt>
                    <dd>{apiKeyHeader}</dd>
                    <dt>Apigee policy</dt>
                    <dd>VerifyAPIKey</dd>
                  </dl>
                )}

                {policyAuthMethods.includes("Basic Authentication") && (
                  <dl>
                    <dt>Verification endpoint</dt>
                    <dd>{basicAuthService}</dd>
                    <dt>Secret reference</dt>
                    <dd>{basicAuthSecretReference}</dd>
                  </dl>
                )}

                {policyAuthMethods.includes("OAuth 2.0") && (
                  <dl>
                    <dt>Grant type</dt>
                    <dd>{oauthGrant}</dd>
                    <dt>Scopes</dt>
                    <dd>{oauthScopes}</dd>
                    <dt>Token path</dt>
                    <dd>{oauthTokenPath}</dd>
                  </dl>
                )}

                {policyAuthMethods.includes("JWT") && (
                  <dl>
                    <dt>Issuer</dt>
                    <dd>{jwtIssuer}</dd>
                    <dt>Audience</dt>
                    <dd>{jwtAudience}</dd>
                    <dt>Algorithm</dt>
                    <dd>{jwtAlgorithm}</dd>
                    <dt>JWKS URL</dt>
                    <dd>{jwksUrl}</dd>
                  </dl>
                )}
                </>}

                <h3>Target Configuration</h3>
                <dl>
                  <dt>Target Server</dt>
                  <dd>
                    {targetMode === "new" ? newTarget : target}
                  </dd>
                  <dt>Selection</dt>
                  <dd>{targetMode}</dd>
                </dl>

                {securityApproach === "policies" && <><h3>Policies & Shared Flows</h3>
                <dl>
                  <dt>Quota</dt>
                  <dd>
                    {policyConfig.quota?.enabled
                      ? policyConfig.quota.policyName
                      : "Disabled"}
                  </dd>

                  <dt>Spike Arrest</dt>
                  <dd>
                    {policyConfig.spikeArrest?.enabled
                      ? policyConfig.spikeArrest.policyName
                      : "Disabled"}
                  </dd>

                  <dt>CORS</dt>
                  <dd>
                    {policyConfig.cors?.enabled
                      ? policyConfig.cors.policyName
                      : "Disabled"}
                  </dd>

                  <dt>JSON Threat Protection</dt>
                  <dd>
                    {policyConfig.jsonThreatProtection?.enabled
                      ? policyConfig.jsonThreatProtection.policyName
                      : "Disabled"}
                  </dd>

                  <dt>Shared Flows</dt>
                  <dd>
                    {policyConfig.sharedFlows?.map((flow: { name?: string } | string) => typeof flow === "string" ? flow : flow.name).filter(Boolean).join(", ") || "None"}
                  </dd>
                </dl>
                </>}
              </>
            )}

            {panel(
              <>
                <h3>Provisioning Plan</h3>
                <ol>
                  <li>Validate API configuration.</li>
                  <li>Generate the Apigee proxy bundle.</li>
                  <li>Provision or reuse Target Server.</li>
                  <li>Import and deploy API proxy.</li>
                  <li>Provision or reuse API Product.</li>
                  <li>Provision or reuse Developer.</li>
                  <li>Provision or reuse Developer App.</li>
                  <li>Configure consumer credentials and access.</li>
                </ol>

                <div className="callout warn">
                  {backendInfo?.dryRun
                    ? "Dry run: the proxy bundle is generated and saved by the backend, but nothing is created or changed in Apigee."
                    : `Live: submitting creates or updates resources in Apigee organization "${backendInfo?.org}" (${env}).`}
                </div>
              </>,
              "aside"
            )}
          </div>
        )}

        {step === 5 && submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="footer">
          <button
            className="secondary"
            onClick={() => {
              if (step === 0) {
                setPage("home");
              } else {
                setStep(step - 1);
              }
              setNotice("");
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>

          <div>
            <button className="secondary" onClick={save} disabled={submitting}>
              Save as Draft
            </button>

            {step < 5 ? (
              <button
                className="primary"
                onClick={next}
                disabled={step === 0 && (!valid || !parsedSpec)}
                title={step === 0 && (!valid || !parsedSpec) ? "Upload and validate the OpenAPI YAML to continue" : undefined}
              >
                Next
              </button>
            ) : (
              <button className="primary" onClick={submit} disabled={submitting}>
                {submitting ? "Submitting…" : <>Submit <ArrowRight size={16} aria-hidden="true" /></>}
              </button>
            )}
          </div>
        </div>
      </>
    );
  }

  // Header search: jumps to a page. It does not query Apigee.
  const headerPageLinks: { label: string; go: () => void }[] = [
    { label: "Dashboard", go: () => setPage("home") },
    { label: "Create API", go: goCreate },
    { label: "Publish API", go: () => setPage("publish") },
    { label: "Access / Read Only", go: () => { setResourceView(null); setPage("resources"); } },
    { label: "Approve Requests", go: () => setPage("approve") },
    { label: "My requests", go: () => setPage("requests") },
  ];
  const headerMatches = headerQuery.trim()
    ? headerPageLinks.filter((item) =>
        item.label.toLowerCase().includes(headerQuery.trim().toLowerCase())
      )
    : [];
  const openHeaderPage = (item: { go: () => void }) => {
    item.go();
    closeSidebarOnSmallScreen();
    setHeaderQuery("");
    setSearchOpen(false);
  };

  return (
    <div className={`shell ${darkMode ? "dark-mode" : ""}`}>
      <header>
        <div className="header-left">
          <button
            type="button"
            className="sidebar-toggle"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label="Toggle navigation"
            title="Toggle navigation"
          >
            <Menu size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <div className="brand">
            <span>Apigee <em>Control Center</em></span>
          </div>
          {/* Org chip hidden for now.
          <span className="connection">
            <i aria-hidden="true" />
            {backendInfo?.mode === "apigee"
              ? `Apigee ${backendInfo.org}${backendInfo.dryRun ? " (dry run)" : ""}`
              : backendOnline === false
                ? "Backend offline"
                : "Backend connected"}
          </span>
          */}
        </div>

        <div
          className={`header-search ${searchOpen ? "is-open" : ""}`}
          role="search"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) {
              setHeaderQuery("");
              setSearchOpen(false);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setHeaderQuery("");
              setSearchOpen(false);
            }
          }}
        >
          <button
            type="button"
            className="search-toggle"
            aria-label={searchOpen ? "Close search" : "Open search"}
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((open) => !open)}
          >
            <Search size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <label className="search-field">
            <span className="sr-only">Search pages</span>
            <Search size={18} strokeWidth={1.8} aria-hidden="true" />
            <input
              type="search"
              value={headerQuery}
              onChange={(event) => setHeaderQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && headerMatches[0]) {
                  openHeaderPage(headerMatches[0]);
                }
              }}
              placeholder="Search pages"
              autoComplete="off"
              aria-controls="header-search-results"
            />
          </label>
          {headerMatches.length > 0 && (
            <ul className="search-results" id="header-search-results">
              {headerMatches.map((item) => (
                <li key={item.label}>
                  <button type="button" onClick={() => openHeaderPage(item)}>
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="top-right" ref={topMenuRef}>
          <button
            type="button"
            className="toolbar-icon"
            onClick={() => setDarkMode((enabled) => !enabled)}
            aria-label={darkMode ? "Use light theme" : "Use dark theme"}
            title={darkMode ? "Use light theme" : "Use dark theme"}
          >
            {darkMode ? (
              <Sun size={18} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="toolbar-icon notification-button"
            onClick={() => setOpenTopMenu((menu) => menu === "notifications" ? null : "notifications")}
            aria-label="Notifications"
            aria-expanded={openTopMenu === "notifications"}
            title="Notifications"
          >
            <Bell size={18} strokeWidth={1.8} aria-hidden="true" />
            <i aria-hidden="true" />
          </button>
          <button
            type="button"
            className="avatar"
            onClick={() => setOpenTopMenu((menu) => menu === "profile" ? null : "profile")}
            aria-label="Open profile"
            aria-expanded={openTopMenu === "profile"}
            title="Profile"
          >
            {portalUserInitials}
          </button>

          {openTopMenu === "notifications" && (
            <section className="top-menu notifications-menu" aria-label="Notifications">
              <div className="top-menu-heading"><strong>Notifications</strong><span>{requests.length} recent</span></div>
              <button type="button" className="notification-item" onClick={() => setOpenTopMenu(null)}>
                <b>Open My Requests to see live request updates</b>
                <small>Updates are supplied by the backend.</small>
              </button>
              <button type="button" className="notification-item" onClick={() => setOpenTopMenu(null)}>
                <b>No static notifications are shown</b>
                <small>Live notifications will appear here when available.</small>
              </button>
              <button type="button" className="view-all-notifications" onClick={() => setOpenTopMenu(null)}>View all notifications</button>
            </section>
          )}

          {openTopMenu === "profile" && (
            <section className="top-menu profile-menu" aria-label="Account menu">
              <div className="profile-summary">
                <span className="profile-avatar-large">{portalUserInitials}</span>
                <div>
                  <strong>{portalUser.name}</strong>
                  <small>{portalUser.email ?? "Signed in to this portal"}</small>
                </div>
              </div>
              <div className="profile-section-label">Organisation</div>
            <div className="profile-org">
                <CircleCheck size={18} aria-hidden="true" className={backendInfo?.mode === "apigee" ? "is-connected" : "is-offline"} />
                <div>
                  <strong>{backendInfo?.org ?? "Not connected"}</strong>
                  <small>
                    {backendInfo?.mode === "apigee"
                      ? `Apigee X · ${env.toUpperCase() || "—"}${backendInfo.dryRun ? " · dry run" : ""}`
                      : "Backend offline"}
                  </small>
                </div>
              </div>
              <p className="profile-note">Only one organisation is connected to this portal.</p>
            </section>
          )}
        </div>
        <div className="legacy-header-status">
          <span className="connection">
            <i />{" "}
            {backendInfo?.mode === "apigee"
              ? `Apigee ${backendInfo.org}${backendInfo.dryRun ? " · dry run" : ""}`
              : backendOnline === false
                ? "Backend offline"
                : "Connecting to backend"}
          </span>
        </div>
      </header>

      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        {nav("Dashboard", "home", "dashboard")}

        <button
          className={`nav create-nav ${page === "create" ? "active" : ""}`}
          title="Create API"
          onClick={goCreate}
        >
          <SidebarIcon name="create" /><span className="nav-label">Create API</span>
        </button>

        {nav("Publish API", "publish", "publish")}
        {nav("Access / Read Only", "resources", "resources")}
        {nav("Approve Requests", "approve", "approve")}

        <hr />

        {nav("My requests", "requests", "requests")}

        <hr />

        <button className={`nav ${page === "resources" && resourceView === "API Proxies" ? "active" : ""}`} onClick={() => { setResourceView("API Proxies"); setPage("resources"); closeSidebarOnSmallScreen(); }}>
          <Layers className="nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" /><span className="nav-label">API Proxies</span>
        </button>

        <button className={`nav ${page === "resources" && resourceView === "API Products" ? "active" : ""}`} onClick={() => { setResourceView("API Products"); setPage("resources"); closeSidebarOnSmallScreen(); }}>
          <Package className="nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" /><span className="nav-label">API Products</span>
        </button>

        <button className={`nav ${page === "resources" && ["Consumers", "Developers", "Developer Apps"].includes(resourceView ?? "") ? "active" : ""}`} onClick={() => { setResourceView("Consumers"); setPage("resources"); closeSidebarOnSmallScreen(); }}>
          <Users className="nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" /><span className="nav-label">Consumers</span>
        </button>

        <button className={`nav ${page === "resources" && resourceView === "Target Servers" ? "active" : ""}`} onClick={() => { setResourceView("Target Servers"); setPage("resources"); closeSidebarOnSmallScreen(); }}>
          <Server className="nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" /><span className="nav-label">Target Servers</span>
        </button>

        <button className={`nav ${page === "resources" && resourceView === "Shared Flows" ? "active" : ""}`} onClick={() => { setResourceView("Shared Flows"); setPage("resources"); closeSidebarOnSmallScreen(); }}>
          <GitBranch className="nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" /><span className="nav-label">Shared Flows</span>
        </button>

      </aside>

      {/* Phone/tablet: tapping outside the open sidebar closes it. */}
      {!sidebarCollapsed && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setSidebarCollapsed(true)}
        />
      )}

      <main>
        {page === "create" ? (
          renderWizard()
        ) : page === "provisioning" ? (
          <ProvisioningConsole
            requestId={requestId}
            apiName={api}
            environment={env}
            onViewRequests={() => setPage("requests")}
            onCreateAnother={goCreate}
          />
        ) : page === "catalog" ? renderCatalog() : page === "home" ? (
          <>
            <section className="dashboard-welcome">
              <h1>Welcome</h1>
              <p>Choose the operation you want to perform.</p>
              <span aria-hidden="true" />
            </section>

            <section className="home-cards dashboard-actions" aria-label="Quick actions">
              {[
                [
                  "Create",
                  "Onboard a new API using OpenAPI YAML.",
                  "Create API",
                  "blue",
                ],
                [
                  "Publish",
                  "Publish an existing proxy to an environment.",
                  "Publish API",
                  "purple",
                ],
                [
                  "Access / Read Only",
                  "View APIs, products and configuration.",
                  "View Resources",
                  "green",
                ],
                [
                  "Approve",
                  "Review onboarding requests.",
                  "Review Requests",
                  "orange",
                ],
              ].map((card, index) => (
                <button
                  key={card[0]}
                  className={`home-card ${card[3]}`}
                  onClick={() =>
                    index === 0
                      ? goCreate()
                      : setPage(
                          index === 1
                            ? "publish"
                            : index === 2
                              ? "resources"
                              : "approve"
                        )
                  }
                >
                  <i>{(() => { const Icon = homeCardIcons[index]; return <Icon size={22} strokeWidth={1.8} aria-hidden="true" />; })()}</i>
                  <h2>{card[0]}</h2>
                  <p>{card[1]}</p>
                  <b>{card[2]} <ArrowRight size={14} aria-hidden="true" /></b>
                </button>
              ))}
            </section>

            <section className="dashboard-section health-monitor">
              <div className="dashboard-section-heading">
                <div>
                  <small>PLATFORM STATUS</small>
                  <h2>Health Monitor</h2>
                  <p>Current health of your API platform.</p>
                </div>
              </div>

              <div className="metrics-grid">
                <div className="metric"><span>API Products</span><strong>{resourcesLoaded ? existingProducts.length : <span className="skeleton skeleton-num" aria-label="Loading" />}</strong><small>Available in Apigee</small></div>
                <div className="metric"><span>Target Servers</span><strong>{resourcesLoaded ? targets.length : <span className="skeleton skeleton-num" aria-label="Loading" />}</strong><small>Available in {env || "the selected environment"}</small></div>
                <div className="metric"><span>Requests in progress</span><strong>{requests.filter((item) => item.status === "PROVISIONING").length}</strong><small>Live provisioning status</small></div>
                <div className="metric"><span>Pending drafts</span><strong>{requests.filter((item) => item.status === "DRAFT").length}</strong><small>Awaiting submission</small></div>
              </div>
            </section>

            <section className="dashboard-section dashboard-requests">
            {panel(
              <>
                <h2>My Requests</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>API Name</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Environment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.length === 0 ? (
                      <tr><td colSpan={5}><TableEmpty title="No requests yet" text="Your onboarding requests will appear here." /></td></tr>
                    ) : requests.slice(0, 5).map((item) => (
                      <tr key={item.id}>
                        <td>{item.id}</td><td>{item.apiName}</td><td>Create API</td>
                        <td><em className={`badge ${item.status === "COMPLETED" ? "green" : item.status === "FAILED" ? "red" : "amber"}`}>{item.status}</em></td>
                        <td>{item.environment}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            </section>
          </>
        ) : page === "requests" ? (
          <>
            {title(
              "My Requests",
              "Track drafts, submitted requests and provisioning progress.",
              <button className="primary" type="button" onClick={goCreate}>+ Create API</button>
            )}

            {panel(
              <>
                <h2>Request History</h2>
                <table>
                  <thead>
                    <tr>
                      {([["id", "Request ID"], ["apiName", "API"], ["type", "Type"], ["status", "Status"]] as const).map(([key, label]) => {
                        const sortable = key !== "type";
                        const active = requestSort.key === key;
                        const Icon = !sortable || !active ? ArrowUpDown : requestSort.dir === "asc" ? ArrowUp : ArrowDown;
                        return (
                          <th key={key} aria-sort={active ? (requestSort.dir === "asc" ? "ascending" : "descending") : undefined}>
                            {sortable ? (
                              <button
                                type="button"
                                className="sort-button"
                                onClick={() => setRequestSort((current) => ({ key: key as "id" | "apiName" | "status", dir: current.key === key && current.dir === "asc" ? "desc" : "asc" }))}
                              >
                                {label}
                                <Icon size={14} aria-hidden="true" />
                              </button>
                            ) : (
                              label
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {requests.length === 0 && (
                      <tr>
                        <td colSpan={4}><TableEmpty title="No requests yet" text="Create an API to start your first onboarding request." action={<button className="primary" type="button" onClick={goCreate}>+ Create API</button>} /></td>
                      </tr>
                    )}
                    {[...requests]
                      .sort((a, b) => {
                        const pick = (r: RequestSummary) => (requestSort.key === "apiName" ? r.apiName : requestSort.key === "status" ? r.status : r.id);
                        const result = String(pick(a)).localeCompare(String(pick(b)), undefined, { numeric: true });
                        return requestSort.dir === "asc" ? result : -result;
                      })
                      .map((item) => (
                      <tr key={item.id}>
                        <td>{item.id}</td>
                        <td>{item.apiName}</td>
                        <td>Create API</td>
                        <td>
                          <em
                            className={`badge ${
                              item.status === "COMPLETED"
                                ? "green"
                                : item.status === "FAILED"
                                  ? "red"
                                  : "amber"
                            }`}
                          >
                            {item.status}
                          </em>
                          {item.status === "DRAFT" && (
                            <button className="text-button" type="button" onClick={() => resumeDraft(item.id)}>
                              Open draft
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {notice && <p className={noticeIsError ? "notice notice-error" : "notice"} role={noticeIsError ? "alert" : "status"}>{notice}</p>}
              </>
            )}
          </>
        ) : page === "resources" ? (
          <>
            {resourceView ? <div className="heading"><h1>{resourceView}</h1></div> : title(
              "Access / Read Only",
              "APIs successfully provisioned through this portal."
            )}

            {resourceView ? (
              <section className="panel">
                {(resourceView === "Developers" || resourceView === "Developer Apps") && (
                  <button className="secondary resource-back-button" type="button" onClick={() => setResourceView("Consumers")}>
                    <ArrowLeft size={16} aria-hidden="true" /> Back
                  </button>
                )}
                {resourceView === "Consumers" ? (
                  <div className="resource-grid">
                    {["Developers", "Developer Apps"].map((kind) => (
                      <div className="panel" key={kind}>
                        <h2>{kind}</h2>
                        <button className="secondary" type="button" onClick={() => setResourceView(kind)}>View</button>
                      </div>
                    ))}
                  </div>
                ) : (
                (() => {
                  const items: Record<string, string[]> = {
                    "API Proxies": existingProxies,
                    "API Products": existingProducts,
                    "Developers": existingDevelopers,
                    "Developer Apps": existingApps,
                    "Target Servers": targets,
                    "Shared Flows": resources.sharedFlows[env] ?? [],
                  };
                  const selected = items[resourceView] ?? [];
                  return selected.length ? (
                    <table><thead><tr><th scope="col">{resourceView === "Developers" ? "Email" : "Name"}</th></tr></thead>
                      <tbody>{selected.map((name) => <tr key={name}><td>{name}</td></tr>)}</tbody>
                    </table>
                  ) : <p>No {resourceView.toLowerCase()} available.</p>;
                })()
                )}
              </section>
            ) : <section className="panel">
              <h2>Published APIs</h2>
              {publishError && <p className="edit-required-message">{publishError}</p>}
              {publishedSelection ? <>
                <button className="secondary" onClick={() => { setPublishedSelection(null); setPublishedSpec(null); }}>Back</button>
                <h3>{publishedSelection.title}</h3><p>{publishedSelection.description}</p>
                <p>API Product: {publishedSelection.product}</p>
                {publishedSpec?.resources.map((resource) => <div key={resource.path}><h4>{resource.path}</h4>{resource.operations.map((operation) => <p key={operation.id}><strong>{operation.method}</strong> {operation.summary || operation.operationId}</p>)}</div>)}
                <details><summary>OpenAPI document</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{publishedSelection.specContent}</pre></details>
              </> : publishedApis.length ? <table><thead><tr><th>API</th><th>Product</th><th>Published</th><th>Documentation</th></tr></thead><tbody>
                {publishedApis.map((entry) => <tr key={entry.product}><td>{entry.title}</td><td>{entry.product}</td><td>{new Date(entry.publishedAt).toLocaleDateString()}</td><td><button className="secondary" onClick={async () => { try { setPublishedSpec(await apiClient.validateSpec(entry.specContent)); setPublishedSelection(entry); setPublishError(""); } catch (error) { setPublishError(error instanceof Error ? error.message : "Unable to open documentation."); } }}>View</button></td></tr>)}
              </tbody></table> : <p>No published APIs yet.</p>}
              <h2>Completed APIs</h2>
              {requests.filter((request) => request.status === "COMPLETED" && request.dryRun === false).length ? (
                <table>
                  <thead><tr><th>API</th><th>Environment</th><th>Completed</th></tr></thead>
                  <tbody>{requests.filter((request) => request.status === "COMPLETED" && request.dryRun === false).map((request) => (
                    <tr key={request.id}><td>{request.apiName}</td><td>{request.environment}</td><td>{new Date(request.updatedAt).toLocaleString()}</td></tr>
                  ))}</tbody>
                </table>
              ) : <p>No completed live APIs found.</p>}
            </section>}
          </>
        ) : page === "publish" ? (
          <>
            {title(
              "Publish API",
              "Publish an API product and its documentation to this portal."
            )}

            {panel(
              <>
                <h2>Publish an API product</h2>
                <p>Published documentation will be visible to anyone with access to this portal. User roles are not configured yet.</p>
                {select("API Product *", publishProduct, setPublishProduct, existingProducts)}
                {field("Display title *", publishTitle, setPublishTitle, "Display title")}
                {field("Description", publishDescription, setPublishDescription, "Description")}
                <label className="field"><span>OpenAPI document *</span><input type="file" accept=".yaml,.yml,.json,application/json" onChange={async (event) => { const file = event.target.files?.[0]; setPublishFile(file?.name ?? ""); setPublishSpec(file ? await file.text() : ""); }} /></label>
                {publishFile && <p>{publishFile}</p>}
                {publishError && <p className="edit-required-message">{publishError}</p>}
                <button className="primary" disabled={publishing} onClick={async () => {
                  if (!publishProduct || !publishTitle.trim() || !publishSpec) { setPublishError("Select a product and OpenAPI document and enter a display title."); return; }
                  setPublishing(true); setPublishError("");
                  try {
                    await apiClient.publishApi({ product: publishProduct, title: publishTitle, description: publishDescription, specContent: publishSpec, environment: env });
                    setPublishedApis(await apiClient.publishedApis()); setResourceView(null); setPublishedSelection(null); setPage("resources");
                  } catch (error) { setPublishError(error instanceof Error ? error.message : "Unable to publish API."); }
                  finally { setPublishing(false); }
                }}>{publishing ? "Publishing…" : "Publish"}</button>
              </>,
              "narrow"
            )}
          </>
        ) : (
          <>
            {title(
              "Approve Requests",
              "Review onboarding requests before provisioning."
            )}

            {panel(
              <>
                <h2>Requests awaiting approval</h2>

                <table>
                  <thead>
                    <tr>
                      <th>Request</th>
                      <th>API</th>
                      <th>Requested by</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.filter((item) => item.status === "DRAFT").length === 0 && (
                      <tr><td colSpan={4}><TableEmpty title="Nothing waiting for review" text="New onboarding requests will appear here for approval." /></td></tr>
                    )}
                    {requests.filter((item) => item.status === "DRAFT").map((item) => (
                      <tr key={item.id}>
                      <td>{item.id}</td>
                      <td>{item.apiName}</td>
                      <td>—</td>
                      <td>
                        <button
                          className="primary"
                          onClick={() => resumeDraft(item.id)}
                        >
                          View Request
                        </button>
                      </td>
                    </tr>
                    ))}
                  </tbody>
                </table>

                {notice && <p className={noticeIsError ? "notice notice-error" : "notice"} role={noticeIsError ? "alert" : "status"}>{notice}</p>}
              </>
            )}
          </>
        )}
      </main>

      {paletteOpen && (() => {
        const matches = headerPageLinks.filter((item) =>
          item.label.toLowerCase().includes(paletteQuery.trim().toLowerCase())
        );
        const choose = (item: { go: () => void }) => {
          openHeaderPage(item);
          setPaletteOpen(false);
        };
        return (
          <div className="palette-backdrop" onMouseDown={() => setPaletteOpen(false)}>
            <div
              className="palette"
              role="dialog"
              aria-modal="true"
              aria-label="Search pages"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <input
                autoFocus
                className="palette-input"
                placeholder="Search pages"
                value={paletteQuery}
                onChange={(event) => {
                  setPaletteQuery(event.target.value);
                  setPaletteIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setPaletteIndex((i) => Math.min(i + 1, matches.length - 1));
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setPaletteIndex((i) => Math.max(i - 1, 0));
                  } else if (event.key === "Enter" && matches[paletteIndex]) {
                    choose(matches[paletteIndex]);
                  } else if (event.key === "Escape") {
                    setPaletteOpen(false);
                  }
                }}
                aria-controls="palette-results"
                aria-label="Search pages"
              />
              <ul className="palette-list" id="palette-results" role="listbox">
                {matches.map((item, index) => (
                  <li key={item.label} role="option" aria-selected={index === paletteIndex}>
                    <button
                      type="button"
                      className={index === paletteIndex ? "is-active" : ""}
                      onMouseEnter={() => setPaletteIndex(index)}
                      onClick={() => choose(item)}
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
              {matches.length === 0 && <p className="palette-empty">No pages match “{paletteQuery}”.</p>}
              <div className="palette-footer">
                <span>↑ ↓ to move</span>
                <span>Enter to open</span>
                <span>Esc to close</span>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
