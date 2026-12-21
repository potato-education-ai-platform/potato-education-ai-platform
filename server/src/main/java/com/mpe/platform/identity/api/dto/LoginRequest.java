package com.mpe.platform.identity.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record LoginRequest(
        @NotBlank @Size(max = 64) String loginName,
        @NotBlank @Size(max = 128) String password,
        @Pattern(regexp = "STUDENT|TEACHER|PARENT|ADMIN", message = "角色不合法") String role
) {
}

