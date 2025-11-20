import { Request, Response, NextFunction } from "express";
import { createClient } from "@supabase/supabase-js";

const sharedAuthCookieName =
  process.env.SHARED_AUTH_COOKIE_NAME || "ybg_dashboard_token";
const dashboardLoginUrl =
  process.env.DASHBOARD_LOGIN_URL || "https://portal.yourbizguru.com/login";
const enforceDashboardLogin =
  process.env.ENFORCE_DASHBOARD_LOGIN === "true" ||
  process.env.NODE_ENV === "production";

const STATIC_ASSET_REGEX =
  /\.(css|js|mjs|map|png|jpe?g|gif|svg|ico|webp|json|txt|woff2?|ttf|otf)$/i;
const PUBLIC_ROUTE_PATTERNS = [
  /^\/api\/auth\//,
  /^\/api\/db\/ping$/,
  /^\/health$/,
  /^\/_health$/,
];

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    "Missing Supabase configuration. Please set SUPABASE_URL and SUPABASE_ANON_KEY"
  );
}

export const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

function parseCookies(cookieHeader?: string | string[]) {
  if (!cookieHeader) {
    return {};
  }

  const header = Array.isArray(cookieHeader)
    ? cookieHeader.join(";")
    : cookieHeader;

  return header.split(";").reduce<Record<string, string>>((acc, cookie) => {
    const [name, ...rest] = cookie.trim().split("=");
    if (!name) return acc;
    acc[name] = decodeURIComponent(rest.join("="));
    return acc;
  }, {});
}

function extractToken(req: Request) {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.split(" ")[1];
  }

  if (sharedAuthCookieName) {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[sharedAuthCookieName]) {
      return cookies[sharedAuthCookieName];
    }
  }

  return null;
}

// Middleware to extract and verify JWT from Authorization header
export async function authenticateToken(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const token = extractToken(req);

    // In development, allow bypass for testing
    const isDevelopment = process.env.NODE_ENV !== "production";

    if (!token) {
      if (isDevelopment) {
        // Development bypass: allow anonymous requests with x-owner-id
        const ownerId = req.headers["x-owner-id"] as string;
        if (ownerId) {
          (req as any).user = {
            id: ownerId,
            email: null,
            metadata: { dev_bypass: true },
          };
          return next();
        }
      }

      // No token and not dev bypass - anonymous
      (req as any).user = null;
      return next();
    }

    if (!supabase) {
      console.error("Supabase client not initialized");
      (req as any).user = null;
      return next();
    }

    // Verify token with Supabase
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      // Invalid token
      console.warn("Invalid auth token:", error?.message);
      (req as any).user = null;
      return next();
    }

    // Attach user to request
    (req as any).user = {
      id: user.id,
      email: user.email,
      metadata: user.user_metadata,
    };

    next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    (req as any).user = null;
    next();
  }
}

// Helper function to require authentication
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!(req as any).user) {
    return res.status(401).json({
      error: "Authentication required. Please sign in to continue.",
    });
  }
  next();
}

// Get user ID from request (production-ready)
export function getUserId(req: Request): string | null {
  const user = (req as any).user;
  return user?.id || null;
}

// Check if user has access to a resource
export function hasAccess(
  resourceUserId: string | null,
  currentUserId: string | null
): boolean {
  if (!resourceUserId || !currentUserId) {
    return false;
  }
  return resourceUserId === currentUserId;
}

function shouldSkipEnforcement(req: Request) {
  if (!enforceDashboardLogin) {
    return true;
  }

  if (req.method === "OPTIONS") {
    return true;
  }

  if (STATIC_ASSET_REGEX.test(req.path)) {
    return true;
  }

  return PUBLIC_ROUTE_PATTERNS.some((pattern) => pattern.test(req.path));
}

function getAbsoluteUrl(req: Request) {
  const protoHeader = req.headers["x-forwarded-proto"];
  const hostHeader = req.headers["x-forwarded-host"];

  const proto = Array.isArray(protoHeader)
    ? protoHeader[0]
    : protoHeader || req.protocol;
  const host = Array.isArray(hostHeader)
    ? hostHeader[0]
    : hostHeader || req.headers.host;

  return `${proto}://${host}${req.originalUrl}`;
}

export function enforceDashboardAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (shouldSkipEnforcement(req)) {
    return next();
  }

  if ((req as any).user) {
    return next();
  }

  const redirectUrl = new URL(dashboardLoginUrl);
  redirectUrl.searchParams.set("redirect", getAbsoluteUrl(req));

  const acceptsHtml = req.headers.accept?.includes("text/html");

  if (acceptsHtml) {
    return res.redirect(302, redirectUrl.toString());
  }

  return res.status(401).json({
    error:
      "Authentication required via portal.yourbizguru.com before accessing this tool.",
    loginUrl: redirectUrl.toString(),
  });
}
