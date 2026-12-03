package com.openelo.market.common;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

// The site calls the market from another origin. Only the configured origins may; once the gateway
// fronts the services (ADR-0022) CORS moves there and this goes.
@Configuration
class WebConfig implements WebMvcConfigurer {

	private final String[] allowedOrigins;

	WebConfig(@Value("${openelo.cors.allowed-origins}") String[] allowedOrigins) {
		this.allowedOrigins = allowedOrigins;
	}

	@Override
	public void addCorsMappings(CorsRegistry registry) {
		registry.addMapping("/**").allowedOrigins(allowedOrigins).allowedMethods("GET", "POST", "PUT", "DELETE")
				.maxAge(3600);
	}
}
