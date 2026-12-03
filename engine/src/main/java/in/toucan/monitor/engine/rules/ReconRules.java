package in.toucan.monitor.engine.rules;

import com.fasterxml.jackson.databind.JsonNode;
import in.toucan.monitor.engine.Fields;
import in.toucan.monitor.engine.Model.Evidence;
import in.toucan.monitor.engine.Model.Outcome;
import in.toucan.monitor.engine.Model.Rec;
import in.toucan.monitor.engine.Model.ReconTotals;
import in.toucan.monitor.engine.Model.RuleResult;
import in.toucan.monitor.engine.Rule;
import in.toucan.monitor.engine.RuleContext;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;

import static in.toucan.monitor.collector.Datasets.CS_TRANSACTIONS;

/** Rule 16: each processor's recon file vs C&S. */
public final class ReconRules {

    private ReconRules() {
    }

    /**
     * R16: for every processor (platformType) in C&S data - SMART_PAY, PAYU, ICICI, Airtel_DQR,
     * Airtel_SQR and any other - compare the processor's own recon-file totals per business date
     * (count, transaction amount, net amount) with C&S. A processor without a configured recon source
     * gets its own NOT_EVALUATED row, so the gap is visible per processor rather than hidden.
     */
    public static final class ProcessorRecon implements Rule {
        public String id() { return "R16"; }
        public String name() { return "Processor recon file vs C&S"; }
        public String category() { return "RECON"; }

        record Agg(long[] count, BigDecimal[] amounts) {
        }

        public List<RuleResult> evaluate(RuleContext ctx) {
            Results r = new Results(this);
            Fields f = ctx.f();
            var refs = List.of(ctx.datasetRef(CS_TRANSACTIONS));
            Optional<String> down = ctx.unavailable(CS_TRANSACTIONS);
            if (down.isPresent()) return r.notEvaluated(down.get(), refs);

            // C&S side: per processor, per date.
            Map<String, Map<LocalDate, Agg>> cs = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
            for (Rec rec : ctx.records(CS_TRANSACTIONS)) {
                JsonNode t = rec.payload();
                String p = f.text(t, "txn.platform");
                LocalDate d = f.date(t, "txn.salesDateTime").orElse(null);
                if (p == null || d == null) continue;
                Agg a = cs.computeIfAbsent(p, k -> new TreeMap<>())
                        .computeIfAbsent(d, k -> new Agg(new long[1], new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO}));
                a.count()[0]++;
                a.amounts()[0] = a.amounts()[0].add(f.decimal(t, "txn.amount").orElse(BigDecimal.ZERO));
                a.amounts()[1] = a.amounts()[1].add(f.decimal(t, "txn.netAmount").orElse(BigDecimal.ZERO));
            }
            Map<String, List<ReconTotals>> files = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
            files.putAll(ctx.data().processorRecon());
            Set<String> processors = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            processors.addAll(cs.keySet());
            processors.addAll(files.keySet());
            List<String> notConfigured = new ArrayList<>();

            for (String p : processors) {
                if (!files.containsKey(p)) {
                    notConfigured.add(p);
                    Map<LocalDate, Agg> days = cs.getOrDefault(p, Map.of());
                    long n = days.values().stream().mapToLong(a -> a.count()[0]).sum();
                    r.add(p, Outcome.NOT_EVALUATED, "Recon file source not configured for " + p
                                    + " (" + n + " C&S transactions in window)", p, null, null, null,
                            new Evidence("processor recon file", "not configured", refs, Map.of("csTransactions", n)));
                    continue;
                }
                for (ReconTotals rt : files.get(p)) {
                    if (!ctx.inWindow(rt.date())) continue;
                    Agg a = cs.getOrDefault(p, Map.of()).get(rt.date());
                    long csCount = a == null ? 0 : a.count()[0];
                    BigDecimal csAmt = a == null ? BigDecimal.ZERO : a.amounts()[0];
                    BigDecimal csNet = a == null ? BigDecimal.ZERO : a.amounts()[1];
                    Map<String, Object> det = new LinkedHashMap<>();
                    det.put("recon.count", rt.count());
                    det.put("cs.count", csCount);
                    det.put("recon.totalAmount", String.valueOf(rt.totalAmount()));
                    det.put("cs.txnAmount", csAmt.toPlainString());
                    det.put("recon.netAmount", String.valueOf(rt.netAmount()));
                    det.put("cs.netAmount", csNet.toPlainString());
                    det.put("recon.processingFees", String.valueOf(rt.processingFees()));
                    det.put("recon.serviceTax", String.valueOf(rt.serviceTax()));
                    det.put("recon.settlementAmount", String.valueOf(rt.settlementAmount()));
                    BigDecimal tol = ctx.config().tolerance();
                    boolean ok = rt.count() == csCount
                            && (rt.totalAmount() == null || rt.totalAmount().subtract(csAmt).abs().compareTo(tol) <= 0)
                            && (rt.netAmount() == null || rt.netAmount().subtract(csNet).abs().compareTo(tol) <= 0);
                    Evidence ev = new Evidence("recon file totals", "C&S totals",
                            List.of(rt.source(), ctx.datasetRef(CS_TRANSACTIONS)), det);
                    r.add(p + " " + rt.date(), ok ? Outcome.PASS : Outcome.FAIL,
                            ok ? p + " recon matches C&S" : p + " recon differs from C&S for " + rt.date(),
                            p, rt.date(), null, null, ev);
                }
            }
            String note = notConfigured.isEmpty() ? null
                    : "Recon file source not configured for: " + String.join(", ", notConfigured) + ".";
            return r.finish(note, refs);
        }
    }
}
