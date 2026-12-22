package com.mpe.platform.identity.api.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record LoginRequest(
    @JsonAlias("account") @NotBlank @Size(max = 64) String loginName,
        @NotBlank @Size(max = 128) String password,
    @Pattern(regexp = "(?i)STUDENT|TEACHER|PARENT|ADMIN", message = "角色不合法") String role
) {
}
