package in.toucan.monitor.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

/**
 * Dashboard access control. Roles: VIEWER (read dashboards, export), OPERATOR (also trigger runs and
 * confirm mappings), ADMIN (everything). Users come from monitor.users (env-provided passwords,
 * bcrypt "{bcrypt}..." or "{noop}..." prefixes). If none are configured an admin with a random
 * password is created and its password printed once at startup.
 *
 * <p>The SPA signs in on its login page (POST /api/auth/login) and sends "Authorization: Bearer". HTTP
 * Basic stays available for scripts and tests. 401 replies carry no WWW-Authenticate header, so the
 * browser never shows its own password pop-up.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

    @Bean
    SecurityFilterChain filterChain(HttpSecurity http, TokenService tokens) throws Exception {
        AuthenticationEntryPoint json401 = (req, res, ex) -> {
            res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            res.setContentType("application/json");
            res.getWriter().write("{\"error\":\"Not signed in or session expired\"}");
        };
        http.csrf(c -> c.disable()) // stateless token/Basic API consumed by the SPA; no cookies are issued
                .sessionManagement(s -> s.sessionCreationPolicy(
                        org.springframework.security.config.http.SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/actuator/health").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/login").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/runs/**", "/api/mappings/**").hasAnyRole("OPERATOR", "ADMIN")
                        .requestMatchers(HttpMethod.PUT, "/api/processors/**").hasAnyRole("OPERATOR", "ADMIN")
                        .requestMatchers("/api/audit/**").hasRole("ADMIN")
                        .requestMatchers("/api/**").hasAnyRole("VIEWER", "OPERATOR", "ADMIN")
                        .anyRequest().permitAll())
                .exceptionHandling(e -> e.authenticationEntryPoint(json401))
                .httpBasic(b -> b.authenticationEntryPoint(json401))
                .addFilterBefore(new BearerFilter(tokens), BasicAuthenticationFilter.class);
        return http.build();
    }

    /** Resolves "Authorization: Bearer <token>" issued by the login page. */
    static final class BearerFilter extends OncePerRequestFilter {
        private final TokenService tokens;

        BearerFilter(TokenService tokens) {
            this.tokens = tokens;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            String token = TokenService.bearer(req.getHeader("Authorization"));
            if (token != null) {
                tokens.lookup(token).ifPresent(s ->
                        SecurityContextHolder.getContext().setAuthentication(tokens.authentication(s)));
            }
            chain.doFilter(req, res);
        }
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(UserDetailsService users, PasswordEncoder enc) {
        DaoAuthenticationProvider p = new DaoAuthenticationProvider();
        p.setUserDetailsService(users);
        p.setPasswordEncoder(enc);
        return new ProviderManager(p);
    }

    @Bean
    UserDetailsService users(MonitorProperties props, PasswordEncoder enc) {
        List<UserDetails> list = new ArrayList<>();
        for (MonitorProperties.User u : props.getUsers()) {
            if (u.getUsername() == null || u.getUsername().isBlank() || u.getPassword() == null
                    || u.getPassword().isBlank()) continue;
            String pw = u.getPassword().startsWith("{") ? u.getPassword() : enc.encode(u.getPassword());
            list.add(User.withUsername(u.getUsername()).password(pw)
                    .roles(u.getRoles().isEmpty() ? new String[]{"VIEWER"} : u.getRoles().toArray(String[]::new)).build());
        }
        if (list.isEmpty()) {
            byte[] b = new byte[18];
            new SecureRandom().nextBytes(b);
            String pw = Base64.getUrlEncoder().withoutPadding().encodeToString(b);
            list.add(User.withUsername("admin").password(enc.encode(pw)).roles("ADMIN").build());
            log.warn("No monitor.users configured. Generated dashboard login admin / {} (set DASH_* env vars)", pw);
        }
        return new InMemoryUserDetailsManager(list);
    }
}
