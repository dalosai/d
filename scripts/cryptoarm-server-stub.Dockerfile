# Stand-in for cryptoarm.server in CI. Not the product image.
# Listens on 3037 so the merged compose port mapping can be exercised.
FROM busybox:1.36
RUN mkdir -p /www && printf 'ok\n' > /www/index.html
EXPOSE 3037
CMD ["httpd", "-f", "-p", "3037", "-h", "/www"]
