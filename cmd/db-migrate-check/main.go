package main

import (
	"fmt"
	"log"
	"os"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/model"
	"github.com/joho/godotenv"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"gorm.io/gorm/schema"
)

func main() {
	_ = godotenv.Load(".env")
	dsn := strings.TrimSpace(os.Getenv("SQL_DSN"))
	if dsn == "" {
		log.Fatal("SQL_DSN is not set; configure it in the environment or .env")
	}

	db, err := openDatabase(dsn)
	if err != nil {
		log.Fatalf("connect to main database: %v", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		log.Fatalf("open database connection: %v", err)
	}
	defer sqlDB.Close()

	models := []any{
		&model.Channel{}, &model.Token{}, &model.User{}, &model.UserSession{}, &model.AuthFlow{},
		&model.ExternalIdentityClaim{}, &model.PasskeyCredential{}, &model.Option{}, &model.LoginEncryptionKey{},
		&model.Redemption{}, &model.Ability{}, &model.Midjourney{}, &model.TopUp{},
		&model.QuotaData{}, &model.Task{}, &model.TaskPlugin{}, &model.Model{}, &model.Vendor{},
		&model.PrefillGroup{}, &model.Setup{}, &model.TwoFA{}, &model.TwoFABackupCode{}, &model.Checkin{},
		&model.SubscriptionOrder{}, &model.UserSubscription{}, &model.SubscriptionPreConsumeRecord{},
		&model.CustomOAuthProvider{}, &model.UserOAuthBinding{}, &model.PerfMetric{}, &model.SystemInstance{},
		&model.SystemTask{}, &model.SystemTaskLock{}, &model.CasbinRule{}, &model.AuthzRole{},
		&model.UserAccessToken{}, &model.ChannelAutoEnable{}, &model.ChannelUpstreamUsage{},
		&model.DomainHomeContent{}, &model.OperationLog{}, &model.AwsModelBan{}, &model.TokenDailyStat{},
		&model.SubscriptionPlan{},
	}

	operations, equivalent, err := checkModels(db, models)
	if err != nil {
		log.Fatal(err)
	}
	printResults("主库", operations, equivalent)

	if logDSN := strings.TrimSpace(os.Getenv("LOG_SQL_DSN")); logDSN != "" {
		logDB, err := openDatabase(logDSN)
		if err != nil {
			log.Fatalf("connect to log database: %v", err)
		}
		logSQLDB, err := logDB.DB()
		if err != nil {
			log.Fatalf("open log database connection: %v", err)
		}
		defer logSQLDB.Close()
		operations, equivalent, err := checkModels(logDB, []any{&model.Log{}, &model.AuditLog{}})
		if err != nil {
			log.Fatal(err)
		}
		printResults("日志库", operations, equivalent)
	} else {
		operations, equivalent, err := checkModels(db, []any{&model.Log{}, &model.AuditLog{}})
		if err != nil {
			log.Fatal(err)
		}
		printResults("日志库（与主库相同）", operations, equivalent)
	}
}

func openDatabase(dsn string) (*gorm.DB, error) {
	var dialector gorm.Dialector
	switch {
	case strings.HasPrefix(dsn, "postgres://"), strings.HasPrefix(dsn, "postgresql://"):
		dialector = postgres.Open(dsn)
	case strings.HasPrefix(dsn, "local"):
		return nil, fmt.Errorf("SQL_DSN=local uses the application's SQLite path; set an explicit database DSN for this checker")
	default:
		if !strings.Contains(dsn, "parseTime") {
			if strings.Contains(dsn, "?") {
				dsn += "&parseTime=true"
			} else {
				dsn += "?parseTime=true"
			}
		}
		dialector = mysql.Open(dsn)
	}
	return gorm.Open(dialector, &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
}

func checkModels(db *gorm.DB, models []any) ([]string, []string, error) {
	var operations []string
	var equivalent []string
	for _, value := range models {
		statement := &gorm.Statement{DB: db}
		if err := statement.Parse(value); err != nil {
			return nil, nil, fmt.Errorf("read expected schema for %T: %w", value, err)
		}
		tableName := statement.Schema.Table
		if !db.Migrator().HasTable(value) {
			operations = append(operations, fmt.Sprintf("CREATE TABLE %s", tableName))
			continue
		}

		for _, field := range statement.Schema.Fields {
			if field.DBName != "" && !db.Migrator().HasColumn(value, field.DBName) {
				operations = append(operations, fmt.Sprintf("ADD COLUMN %s.%s", tableName, field.DBName))
			}
		}
		indexes := statement.Schema.ParseIndexes()
		indexNames := make([]string, 0, len(indexes))
		for name := range indexes {
			indexNames = append(indexNames, name)
		}
		slices.Sort(indexNames)
		existingIndexes, err := db.Migrator().GetIndexes(value)
		if err != nil {
			return nil, nil, fmt.Errorf("read indexes for %s: %w", tableName, err)
		}
		for _, name := range indexNames {
			if db.Migrator().HasIndex(value, name) {
				continue
			}
			expected := indexColumns(indexes[name])
			match := ""
			for _, existing := range existingIndexes {
				if slices.Equal(expected, existing.Columns()) {
					match = existing.Name()
					break
				}
			}
			if match != "" {
				equivalent = append(equivalent, fmt.Sprintf("%s.%s 等价于现有索引 %s（列：%s）", tableName, name, match, strings.Join(expected, ", ")))
			} else {
				operations = append(operations, fmt.Sprintf("CREATE INDEX %s ON %s（列：%s）", name, tableName, strings.Join(expected, ", ")))
			}
		}
	}
	return operations, equivalent, nil
}

func printResults(databaseName string, operations, equivalent []string) {
	fmt.Printf("[%s]\n", databaseName)
	if len(operations) == 0 {
		fmt.Println("未发现缺失的数据表、字段或索引。")
	} else {
		fmt.Printf("发现 %d 项可能需要的结构变更：\n", len(operations))
		for _, operation := range operations {
			fmt.Printf("- %s\n", operation)
		}
	}
	if len(equivalent) > 0 {
		fmt.Println("以下索引名称不同，但列定义等价，不需要重建：")
		for _, item := range equivalent {
			fmt.Printf("- %s\n", item)
		}
	}
	fmt.Println("注意：此检查只读取数据库结构，不执行变更；不会识别字段类型变化或全部自定义数据迁移。")
}

func indexColumns(index schema.Index) []string {
	columns := make([]string, 0, len(index.Fields))
	for _, field := range index.Fields {
		if field.Field != nil {
			columns = append(columns, field.DBName)
		}
	}
	return columns
}
