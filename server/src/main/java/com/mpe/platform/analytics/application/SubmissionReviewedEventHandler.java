package com.mpe.platform.analytics.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.outbox.OutboxEvent;
import com.mpe.platform.common.outbox.OutboxEventHandler;
import org.springframework.stereotype.Component;

@Component
public class SubmissionReviewedEventHandler implements OutboxEventHandler {
    private final ObjectMapper objectMapper;
    private final ReportProjectionService reportProjectionService;

    public SubmissionReviewedEventHandler(ObjectMapper objectMapper, ReportProjectionService reportProjectionService) {
        this.objectMapper = objectMapper;
        this.reportProjectionService = reportProjectionService;
    }

    @Override
    public String eventType() {
        return "SUBMISSION_REVIEWED";
    }

    @Override
    public void handle(OutboxEvent event) {
        try {
            JsonNode payload = objectMapper.readTree(event.payloadJson());
            long studentId = payload.path("studentId").asLong(0);
            if (studentId <= 0) {
                throw new IllegalArgumentException("Missing studentId in SUBMISSION_REVIEWED payload");
            }
            reportProjectionService.rebuildForStudent(studentId);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("Invalid SUBMISSION_REVIEWED payload", e);
        }
    }
}

