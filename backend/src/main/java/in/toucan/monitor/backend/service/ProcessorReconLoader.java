package in.toucan.monitor.backend.service;

import in.toucan.monitor.backend.config.MonitorProperties;
import in.toucan.monitor.engine.Fields;
import in.toucan.monitor.engine.Model;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Loads each processor's recon CSV files (SMART_PAY, PAYU, ICICI, Airtel_DQR, Airtel_SQR, ...) from the
 * directory configured for it under monitor.processor-recon.&lt;PROCESSOR&gt; and aggregates them per business
 * date. A processor is "configured" only when it is enabled, has a directory, and names its date and amount
 * columns (monitor.processor-recon.X.columns: date, amount, processingFee, serviceTax, settlementAmount,
 * netAmount). Nothing about file layout is assumed.
 */
@Service
public class ProcessorReconLoader {

    private static final Logger log = LoggerFactory.getLogger(ProcessorReconLoader.class);
    static final List<String> REQUIRED = List.of("date", "amount");

    private final Map<String, MonitorProperties.ReconSource> sources;

    public ProcessorReconLoader(MonitorProperties props) {
        this.sources = props.getProcessorRecon();
    }

    static boolean configured(MonitorProperties.ReconSource s) {
        return s != null && s.isEnabled() && s.getDirectory() != null
                && REQUIRED.stream().allMatch(k -> s.getColumns().containsKey(k));
    }

    /** Processor codes with a usable recon source. */
    public Set<String> configuredProcessors() {
        Set<String> out = new TreeSet<>();
        sources.forEach((p, s) -> { if (configured(s)) out.add(p); });
        return out;
    }

    /** Totals per configured processor (an empty list = configured but no readable rows). */
    public Map<String, List<Model.ReconTotals>> load() {
        Map<String, List<Model.ReconTotals>> out = new TreeMap<>();
        sources.forEach((p, s) -> { if (configured(s)) out.put(p, load(p, s)); });
        return out;
    }

    private List<Model.ReconTotals> load(String processor, MonitorProperties.ReconSource cfg) {
        Map<LocalDate, Agg> byDate = new HashMap<>();
        DateTimeFormatter df = DateTimeFormatter.ofPattern(cfg.getDateFormat());
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(Path.of(cfg.getDirectory()), cfg.getFileGlob())) {
            for (Path file : ds) {
                List<String> lines = Files.readAllLines(file);
                if (lines.isEmpty()) continue;
                List<String> header = split(lines.get(0));
                Map<String, Integer> idx = new HashMap<>();
                cfg.getColumns().forEach((logical, col) -> idx.put(logical, header.indexOf(col)));
                if (idx.get("date") < 0 || idx.get("amount") < 0) {
                    log.warn("{} recon file {} lacks the configured date/amount columns", processor, file.getFileName());
                    continue;
                }
                for (String line : lines.subList(1, lines.size())) {
                    List<String> c = split(line);
                    LocalDate d;
                    try {
                        d = LocalDate.parse(c.get(idx.get("date")).trim().substring(0, cfg.getDateFormat().length()), df);
                    } catch (Exception e) {
                        continue;
                    }
                    Agg a = byDate.computeIfAbsent(d, k -> new Agg(file));
                    a.count++;
                    a.amount = a.amount.add(num(c, idx.get("amount")));
                    a.fees = a.fees.add(num(c, idx.getOrDefault("processingFee", -1)));
                    a.tax = a.tax.add(num(c, idx.getOrDefault("serviceTax", -1)));
                    a.settle = a.settle.add(num(c, idx.getOrDefault("settlementAmount", -1)));
                    a.net = a.net.add(num(c, idx.getOrDefault("netAmount", -1)));
                    a.hasNet |= idx.getOrDefault("netAmount", -1) >= 0;
                }
            }
        } catch (IOException e) {
            log.warn("{} recon directory unreadable: {}", processor, e.getMessage());
            return List.of();
        }
        List<Model.ReconTotals> out = new ArrayList<>();
        byDate.forEach((d, a) -> out.add(new Model.ReconTotals(d, a.count, a.amount, a.fees, a.tax, a.settle,
                a.hasNet ? a.net : null, new Model.SourceRef("RECON_FILE", "ext.recon." + processor,
                a.file.toString(), null, d.toString(), null, Instant.now()))));
        return out;
    }

    private static BigDecimal num(List<String> c, int i) {
        if (i < 0 || i >= c.size()) return BigDecimal.ZERO;
        return Fields.parseAmount(c.get(i)).orElse(BigDecimal.ZERO);
    }

    /** Minimal CSV split honouring double quotes. */
    static List<String> split(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder sb = new StringBuilder();
        boolean q = false;
        for (char ch : line.toCharArray()) {
            if (ch == '"') q = !q;
            else if (ch == ',' && !q) {
                out.add(sb.toString());
                sb.setLength(0);
            } else sb.append(ch);
        }
        out.add(sb.toString());
        return out;
    }

    private static final class Agg {
        final Path file;
        long count;
        BigDecimal amount = BigDecimal.ZERO, fees = BigDecimal.ZERO, tax = BigDecimal.ZERO, settle = BigDecimal.ZERO,
                net = BigDecimal.ZERO;
        boolean hasNet;

        Agg(Path f) {
            file = f;
        }
    }
}
