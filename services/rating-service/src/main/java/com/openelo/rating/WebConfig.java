package com.openelo.rating;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

// The site is static and served from another origin; it only reads, so GET is all it may send.
@Configuration
class WebConfig implements WebMvcConfigurer {

	private final String[] allowedOrigins;

	WebConfig(@Value("${openelo.cors.allowed-origins}") String[] allowedOrigins) {
		this.allowedOrigins = allowedOrigins;
	}

	@Override
	public void addCorsMappings(CorsRegistry registry) {
		registry.addMapping("/**").allowedOrigins(allowedOrigins).allowedMethods("GET").maxAge(3600);
	}
}
