package in.toucan.monitor.backend.web;

import in.toucan.monitor.backend.config.TokenService;
import in.toucan.monitor.backend.service.AuditService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/** Login page backend: sign in, who am I, sign out. Every attempt is audited (never the password). */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager auth;
    private final TokenService tokens;
    private final AuditService audit;

    public AuthController(AuthenticationManager auth, TokenService tokens, AuditService audit) {
        this.auth = auth;
        this.tokens = tokens;
        this.audit = audit;
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody Map<String, String> body, HttpServletRequest req) {
        String user = body.getOrDefault("username", "").trim();
        String pw = body.getOrDefault("password", "");
        if (user.isEmpty() || pw.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Enter your username and password"));
        }
        if (tokens.isLocked(user)) {
            audit.log(user, "LOGIN_LOCKED", "from " + req.getRemoteAddr());
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("error", "Too many failed attempts. Try again in a few minutes."));
        }
        try {
            Authentication a = auth.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(user, pw));
            String token = tokens.issue(a);
            audit.log(user, "LOGIN", "from " + req.getRemoteAddr());
            Map<String, Object> out = new LinkedHashMap<>(me(a));
            out.put("token", token);
            return ResponseEntity.ok(out);
        } catch (AuthenticationException e) {
            boolean locked = tokens.recordFailure(user);
            audit.log(user, "LOGIN_FAILED", "from " + req.getRemoteAddr() + (locked ? " (locked)" : ""));
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Incorrect username or password"));
        }
    }

    @GetMapping("/me")
    public Map<String, Object> me() {
        return me(SecurityContextHolder.getContext().getAuthentication());
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(@RequestHeader(value = "Authorization", required = false) String header) {
        tokens.revoke(TokenService.bearer(header));
        audit.log("LOGOUT", "");
        return Map.of("ok", true);
    }

    private static Map<String, Object> me(Authentication a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("username", a.getName());
        m.put("roles", a.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .map(r -> r.replaceFirst("^ROLE_", "")).sorted().toList());
        return m;
    }
}
