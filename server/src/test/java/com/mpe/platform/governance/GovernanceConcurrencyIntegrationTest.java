package com.mpe.platform.governance;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewDecisionRequest;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewTaskView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.SubmitContentRequest;
import com.mpe.platform.governance.application.GovernanceService;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.identity.security.AuthPrincipal;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class GovernanceConcurrencyIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private GovernanceService governanceService;
    @Autowired
    private IdempotencyService idempotencyService;
    @Autowired
    private AuthService authService;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void concurrentApproveAndRejectLetExactlyOneDecisionWin() throws Exception {
        LoginSession studentSession = login("STU12345", "123456", "STUDENT");
        LoginSession adminSession = login("admin", "12345", "ADMIN");
        AuthPrincipal student = authService.authenticateAccessToken(studentSession.accessToken()).orElseThrow();
        AuthPrincipal admin = authService.authenticateAccessToken(adminSession.accessToken()).orElseThrow();
        var item = governanceService.submitContent(student,
                new SubmitContentRequest("POST", "并发审核", "同一内容只能被裁决一次", null));
        long taskId = item.reviewTaskId();
        ReviewDecisionRequest approve = new ReviewDecisionRequest("APPROVE", "同意发布");
        ReviewDecisionRequest reject = new ReviewDecisionRequest("REJECT", "拒绝发布");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<ReviewTaskView> left = pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return idempotencyService.execute(admin.accountId(), "admin:content:review:" + taskId,
                        "governance-race-approve", approve, ReviewTaskView.class,
                        () -> governanceService.decideTask(admin, taskId, approve));
            });
            Future<ReviewTaskView> right = pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return idempotencyService.execute(admin.accountId(), "admin:content:review:" + taskId,
                        "governance-race-reject", reject, ReviewTaskView.class,
                        () -> governanceService.decideTask(admin, taskId, reject));
            });
            start.countDown();
            int success = 0;
            int conflicts = 0;
            for (Future<ReviewTaskView> future : List.of(left, right)) {
                try {
                    ReviewTaskView result = future.get(15, TimeUnit.SECONDS);
                    assertThat(result.status()).isIn("APPROVED", "REJECTED");
                    success++;
                } catch (ExecutionException e) {
                    assertThat(e.getCause()).isInstanceOf(BusinessException.class);
                    conflicts++;
                }
            }
            assertThat(success).isEqualTo(1);
            assertThat(conflicts).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
        Map<String, Object> task = jdbc.queryForMap("SELECT status FROM mpe_content_review_task WHERE id = ?", taskId);
        Map<String, Object> content = jdbc.queryForMap("SELECT status FROM mpe_content_item WHERE id = ?", item.id());
        assertThat(task.get("status")).isIn("APPROVED", "REJECTED");
        if ("APPROVED".equals(task.get("status"))) {
            assertThat(content.get("status")).isEqualTo("PUBLISHED");
        } else {
            assertThat(content.get("status")).isEqualTo("REJECTED");
        }
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_audit_log
                WHERE action IN ('CONTENT_APPROVED', 'CONTENT_REJECTED') AND resource_id = ?
                """, Integer.class, String.valueOf(item.id()))).isEqualTo(1);
    }
}
