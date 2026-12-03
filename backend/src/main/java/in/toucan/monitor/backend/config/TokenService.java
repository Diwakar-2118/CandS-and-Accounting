package in.toucan.monitor.backend.config;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Dashboard sessions for the login page. Tokens are 256-bit random values held in memory (a restart
 * signs everyone out), valid for 8 hours of inactivity at most and refreshed on use. Repeated failed
 * logins lock that username for 5 minutes.
 */
@Component
public class TokenService {

    static final Duration IDLE = Duration.ofHours(8);
    static final int MAX_FAILURES = 5;
    static final Duration LOCKOUT = Duration.ofMinutes(5);

    public record Session(String username, List<String> roles, Instant expiresAt) {
    }

    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final Map<String, int[]> failures = new ConcurrentHashMap<>();
    private final Map<String, Instant> lockedUntil = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final Clock clock;

    public TokenService(Clock clock) {
        this.clock = clock;
    }

    public String issue(Authentication auth) {
        byte[] b = new byte[32];
        random.nextBytes(b);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        List<String> roles = auth.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .map(a -> a.replaceFirst("^ROLE_", "")).sorted().toList();
        sessions.put(token, new Session(auth.getName(), roles, clock.instant().plus(IDLE)));
        failures.remove(auth.getName());
        return token;
    }

    /** Valid session for the token, sliding its expiry; empty if unknown or expired. */
    public Optional<Session> lookup(String token) {
        if (token == null) return Optional.empty();
        Session s = sessions.get(token);
        if (s == null) return Optional.empty();
        Instant now = clock.instant();
        if (now.isAfter(s.expiresAt())) {
            sessions.remove(token);
            return Optional.empty();
        }
        Session refreshed = new Session(s.username(), s.roles(), now.plus(IDLE));
        sessions.put(token, refreshed);
        return Optional.of(refreshed);
    }

    public Authentication authentication(Session s) {
        return UsernamePasswordAuthenticationToken.authenticated(s.username(), null,
                s.roles().stream().map(r -> (GrantedAuthority) () -> "ROLE_" + r).toList());
    }

    public void revoke(String token) {
        if (token != null) sessions.remove(token);
    }

    public boolean isLocked(String username) {
        Instant until = lockedUntil.get(username);
        if (until == null) return false;
        if (clock.instant().isAfter(until)) {
            lockedUntil.remove(username);
            failures.remove(username);
            return false;
        }
        return true;
    }

    /** @return true if this failure locked the account */
    public boolean recordFailure(String username) {
        int n = failures.computeIfAbsent(username, k -> new int[1])[0] += 1;
        if (n >= MAX_FAILURES) {
            lockedUntil.put(username, clock.instant().plus(LOCKOUT));
            return true;
        }
        return false;
    }

    public static String bearer(String header) {
        return header != null && header.startsWith("Bearer ") ? header.substring(7).trim() : null;
    }
}
