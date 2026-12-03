package in.toucan.monitor.engine;

import java.util.List;

/** Read access to stored source data for one evaluation window. */
public interface DataView {

    Model.DatasetState state(String dataset);

    List<Model.Rec> records(String dataset);

    /** Transaction-type mappings with their confirmation status (loaded from Accounting, stored in the DB). */
    List<Model.TtMapping> mappings();

    /**
     * Processor recon-file totals, keyed by processor code (platformType). Only processors whose recon
     * source is configured appear; an empty list means configured but no rows found.
     */
    java.util.Map<String, List<Model.ReconTotals>> processorRecon();

}
